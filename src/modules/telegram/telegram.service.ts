import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Api, Bot, Keyboard } from 'grammy';
import { PrismaService } from 'providers/prisma/prisma.service';
import { comparePatientResponseQueueFifo } from '../../common/patient-response-queue.util';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Bot | null = null;
  private readonly lastBotMessageIdByChatId = new Map<string, number>();
  private readonly pendingByToken = new Map<
    string,
    { checkinId: string; doctorId: string; phone: string; createdAt: number }
  >();
  private readonly pendingTokenByChatId = new Map<string, string>();
  private readonly subscriptionsByCheckinId = new Map<
    string,
    {
      chatId: string;
      phone: string;
      lastQueueNumber: number | null;
      initialQueueNumber: number | null;
    }
  >();

  constructor(private readonly prismaService: PrismaService) {}

  private get botUsername(): string {
    const raw = (process.env.TELEGRAM_BOT_USERNAME ?? 'meduzaal_bot').trim();
    const withoutScheme = raw.replace(/^https?:\/\/t\.me\//i, '');
    return withoutScheme.replace(/^@/, '');
  }

  private get botToken(): string | null {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    return token ? token : null;
  }

  private get botApi(): Api | null {
    const token = this.botToken;
    if (!token) return null;
    return new Api(token);
  }

  onModuleInit() {
    const token = this.botToken;
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN yoq. Telegram bot o‘chirilgan.');
      return;
    }

    this.bot = new Bot(token);
    this.bot.command('start', async (ctx) => {
      const payload = (ctx.match ?? '').toString().trim();
      if (!payload) {
        await ctx.reply('salom');
        return;
      }
      const pending = this.pendingByToken.get(payload);
      if (!pending) {
        await ctx.reply('Ulanish havolasi eskirgan yoki noto‘g‘ri.');
        return;
      }
      this.pendingTokenByChatId.set(String(ctx.chat.id), payload);
      await ctx.reply("Telefon raqamingizni yuboring (faqat tugma orqali):", {
        reply_markup: new Keyboard()
          .requestContact('Telefon raqamni yuborish')
          .resized()
          .oneTime(),
      });
    });
    this.bot.on('message:contact', async (ctx) => {
      const chatId = String(ctx.chat.id);
      const tokenFromChat = this.pendingTokenByChatId.get(chatId);
      if (!tokenFromChat) {
        await ctx.reply("Avval check-in sahifasidan botga ulanish tugmasini bosing.");
        return;
      }
      const pending = this.pendingByToken.get(tokenFromChat);
      if (!pending) {
        await ctx.reply('Ulanish havolasi eskirgan. Qayta urinib ko‘ring.', {
          reply_markup: { remove_keyboard: true },
        });
        return;
      }

      const checkin = await this.prismaService.patientResponse.findUnique({
        where: { id: pending.checkinId },
        include: { patient: true },
      });
      if (!checkin) {
        await ctx.reply('Check-in topilmadi. Iltimos, qayta ro‘yxatdan o‘ting.', {
          reply_markup: { remove_keyboard: true },
        });
        return;
      }
      if (
        !this.comparePhones(checkin.patient.phone_number ?? '', ctx.message.contact.phone_number ?? '')
      ) {
        await ctx.reply(
          "Xatolik: yuborilgan telefon raqami check-in dagi raqam bilan mos emas.",
          { reply_markup: { remove_keyboard: true } },
        );
        return;
      }

      const queueMeta = await this.getQueuePosition(checkin.id);
      const queueNumber = queueMeta?.queueNumber ?? 1;
      const initialQueue = queueNumber;
      const progressPercent = this.calculateWaitingQueueProgressPercent(initialQueue, queueNumber);
      const waitMinutes = Math.max(0, (queueNumber - 1) * 3 + 2);

      this.subscriptionsByCheckinId.set(checkin.id, {
        chatId,
        phone: this.normalizePhone(checkin.patient.phone_number ?? ''),
        lastQueueNumber: queueNumber,
        initialQueueNumber: initialQueue,
      });
      this.pendingByToken.delete(tokenFromChat);
      this.pendingTokenByChatId.delete(chatId);

      const doctorLabel = await this.getDoctorShifokorLabel(checkin.doctor_id);
      const body =
        queueNumber === 1
          ? this.formatNavbatKeldiMessage(doctorLabel)
          : this.formatQueueStatusMessage({
              headline: "Ro'yxatdan o'tdingiz. Navbat yangilanishlari shu botga yuboriladi.",
              queueNumber,
              progressPercent,
              waitMinutes,
            });
      await ctx.reply(body, {
        reply_markup: { remove_keyboard: true },
      });
    });
    this.bot.on('message:text', async (ctx) => {
      const chatId = String(ctx.chat.id);
      if (!this.pendingTokenByChatId.has(chatId)) return;
      if (ctx.message.text.startsWith('/start')) return;
      await ctx.reply("Iltimos, faqat 'Telefon raqamni yuborish' tugmasi orqali yuboring.");
    });

    const pollingEnabled =
      process.env.TELEGRAM_POLLING !== '0' && process.env.TELEGRAM_POLLING !== 'false';

    if (!pollingEnabled) {
      this.logger.log(
        'Telegram: polling o‘chirilgan (TELEGRAM_POLLING=false). Yangilanishlar faqat POST /telegram/webhook orqali.',
      );
      return;
    }

    void (async () => {
      try {
        // Polling uchun avval webhook o‘chiriladi — aks holda Telegram `getUpdates` bermaydi.
        await this.bot!.api.deleteWebhook({ drop_pending_updates: true });
        await this.bot!.start();
        this.logger.log('Telegram bot polling mode ishga tushdi');
      } catch (error) {
        this.logger.warn(`Telegram polling start xatosi: ${(error as Error).message}`);
      }
    })();
  }

  async onModuleDestroy() {
    if (this.bot) {
      await this.bot.stop();
    }
  }

  createDeepLink(input: {
    checkinId: string;
    doctorId: string;
    phone: string;
  }): { url: string; token: string } {
    const token = randomBytes(16).toString('hex');
    this.pendingByToken.set(token, {
      checkinId: input.checkinId,
      doctorId: input.doctorId,
      phone: this.normalizePhone(input.phone),
      createdAt: Date.now(),
    });
    return { url: `https://t.me/${this.botUsername}?start=${token}`, token };
  }

  async handleWebhook(update: any): Promise<void> {
    if (!this.bot) return;
    await this.bot.handleUpdate(update);
  }

  async notifyTurnStarted(input: { checkinId: string; doctorName?: string }): Promise<void> {
    const sub = this.subscriptionsByCheckinId.get(input.checkinId);
    if (!sub) return;
    const doctorLabel = this.toDoctorTitleLabel(input.doctorName?.trim() || 'Shifokor');
    const text = this.formatNavbatKeldiMessage(doctorLabel);
    await this.sendMessage(sub.chatId, text);
  }

  async notifyQueueProgress(doctorId: string): Promise<void> {
    const doctorLabel = await this.getDoctorShifokorLabel(doctorId);
    const responses = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: doctorId },
      select: { id: true, workflow_payload: true, created_at: true, updated_at: true },
    });
    const queueSorted = responses
      .filter((r) => this.readWorkflowStatus(r.workflow_payload) === 'queue')
      .sort(comparePatientResponseQueueFifo);
    let queueNumber = 1;
    for (const response of queueSorted) {
      const sub = this.subscriptionsByCheckinId.get(response.id);
      if (!sub) {
        queueNumber += 1;
        continue;
      }
      if (sub.lastQueueNumber === queueNumber) {
        queueNumber += 1;
        continue;
      }
      if (sub.initialQueueNumber == null) {
        sub.initialQueueNumber = queueNumber;
      } else if (queueNumber > sub.initialQueueNumber) {
        sub.initialQueueNumber = queueNumber;
      }

      sub.lastQueueNumber = queueNumber;
      const waitMinutes = Math.max(0, (queueNumber - 1) * 3 + 2);
      const initialQueue = sub.initialQueueNumber ?? queueNumber;
      const progressPercent = this.calculateWaitingQueueProgressPercent(initialQueue, queueNumber);
      const text =
        queueNumber === 1
          ? this.formatNavbatKeldiMessage(doctorLabel)
          : this.formatQueueStatusMessage({
              headline: 'Navbatingiz yaqinlashyapdi.',
              queueNumber,
              progressPercent,
              waitMinutes,
            });
      await this.sendMessage(sub.chatId, text);
      queueNumber += 1;
    }
  }

  /**
   * Kutilayotganlar uchun foiz: haqiqiy navbat kelguncha 100% bo‘lmaydi (maks 99%).
   * Birinchi turgan (lekin hali chaqirilmagan) — pastroq foiz (masalan 85%).
   */
  private calculateWaitingQueueProgressPercent(initialQueue: number, currentQueue: number): number {
    if (initialQueue <= 1 && currentQueue <= 1) {
      return 85;
    }
    const denominator = Math.max(1, initialQueue - 1);
    const completed = Math.max(0, initialQueue - currentQueue);
    const percent = Math.round((completed / denominator) * 100);
    return Math.max(0, Math.min(99, percent));
  }

  /** Navbatdagi tartib: faqat `workflow.status === queue` bo‘lgan yozuvlar sanaladi. */
  private async getQueuePosition(checkinId: string): Promise<{ queueNumber: number } | null> {
    const row = await this.prismaService.patientResponse.findUnique({
      where: { id: checkinId },
      select: { doctor_id: true },
    });
    if (!row) return null;
    const responses = await this.prismaService.patientResponse.findMany({
      where: { doctor_id: row.doctor_id },
      select: { id: true, workflow_payload: true, created_at: true, updated_at: true },
    });
    const inQueue = responses
      .filter((r) => this.readWorkflowStatus(r.workflow_payload) === 'queue')
      .sort(comparePatientResponseQueueFifo);
    const idx = inQueue.findIndex((r) => r.id === checkinId);
    return idx >= 0 ? { queueNumber: idx + 1 } : null;
  }

  private formatQueueStatusMessage(input: {
    headline: string;
    queueNumber: number;
    progressPercent: number;
    waitMinutes: number;
  }): string {
    const bar = this.buildProgressBarVisual(input.progressPercent);
    return `${input.headline}\n\nJoriy navbat raqamingiz: #${input.queueNumber}\n\n${bar} ${input.progressPercent}%\nTaxminiy vaqt: ${input.waitMinutes} daq`;
  }

  /** Dashboardda navbat #1 yoki qabul boshlanganda — bir xil blok (100%, 0 daq). `doctorLabel` masalan `Dr. amin`. */
  private formatNavbatKeldiMessage(doctorLabel: string): string {
    return this.formatQueueStatusMessage({
      headline: `Sizning navbatingiz keldi.\n\nShifokor: ${doctorLabel}`,
      queueNumber: 1,
      progressPercent: 100,
      waitMinutes: 0,
    });
  }

  private async getDoctorShifokorLabel(doctorId: string): Promise<string> {
    const d = await this.prismaService.doctors.findUnique({
      where: { id: doctorId },
      select: { full_name: true, specialization: true },
    });
    const raw = d?.full_name?.trim() || d?.specialization?.trim() || 'Shifokor';
    return this.toDoctorTitleLabel(raw);
  }

  /** Agar nomda `Dr` bo‘lmasa, `Dr. ` qo‘shiladi. */
  private toDoctorTitleLabel(name: string): string {
    const t = name.trim();
    if (!t) return 'Dr. Shifokor';
    if (/^dr\.?\s/i.test(t)) return t;
    return `Dr. ${t}`;
  }

  /** Qavsiz: ████████████ (to‘ldirilgan) + ░ (bo‘sh). */
  private buildProgressBarVisual(progressPercent: number): string {
    const totalBlocks = 12;
    const filledBlocks = Math.max(
      0,
      Math.min(totalBlocks, Math.round((progressPercent / 100) * totalBlocks)),
    );
    const emptyBlocks = totalBlocks - filledBlocks;
    return `${'█'.repeat(filledBlocks)}${'░'.repeat(emptyBlocks)}`;
  }

  private normalizePhone(phone: string): string {
    const digits = phone.replace(/\D+/g, '');
    if (!digits) return '';
    return digits.startsWith('998') ? `+${digits}` : `+${digits}`;
  }

  /** API va bot bir xil qoida bilan telefonlarni solishtiradi (`+998 …` / probellar farqi yo‘q). */
  comparePhones(a: string, b: string): boolean {
    const na = this.normalizePhone(a);
    const nb = this.normalizePhone(b);
    if (!na || !nb) return false;
    return na === nb;
  }

  private readWorkflowStatus(aiAnalysis: string | null): 'queue' | 'in_progress' | 'completed' | 'history' {
    if (!aiAnalysis) return 'queue';
    try {
      const parsed = JSON.parse(aiAnalysis) as { workflow?: { status?: string } };
      const raw = parsed?.workflow?.status;
      if (raw === 'in_progress' || raw === 'completed' || raw === 'history') return raw;
      return 'queue';
    } catch {
      return 'queue';
    }
  }

  private async sendMessage(chatId: string, text: string): Promise<void> {
    const api = this.botApi;
    if (!api) return;
    try {
      const previousMessageId = this.lastBotMessageIdByChatId.get(chatId);
      if (typeof previousMessageId === 'number') {
        try {
          await api.deleteMessage(chatId, previousMessageId);
        } catch (error) {
          this.logger.warn(
            `Telegram deleteMessage xatoligi: ${(error as Error).message}`,
          );
        }
      }

      const sent = await api.sendMessage(chatId, text);
      this.lastBotMessageIdByChatId.set(chatId, sent.message_id);
    } catch (error) {
      this.logger.warn(`Telegram sendMessage xatoligi: ${(error as Error).message}`);
    }
  }
}

