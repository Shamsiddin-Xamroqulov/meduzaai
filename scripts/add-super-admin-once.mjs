import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const phone = process.argv[2] ?? '+998979105060';
const plainPassword = process.argv[3] ?? 'amin123';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

try {
  const existing = await prisma.users.findUnique({
    where: { phone_number: phone },
    include: { admins: true, doctors: true },
  });

  if (existing) {
    if (existing.admins[0]?.is_super) {
      const hash = await bcrypt.hash(plainPassword, 10);
      await prisma.users.update({
        where: { id: existing.id },
        data: { password: hash },
      });
      console.log('Already super admin, password updated:', existing.id);
      process.exit(0);
    }

    const hash = await bcrypt.hash(plainPassword, 10);

    if (existing.doctors[0]) {
      await prisma.doctors.delete({ where: { user_id: existing.id } });
    }

    await prisma.users.update({
      where: { id: existing.id },
      data: { role: 'admin', password: hash },
    });

    await prisma.admins.upsert({
      where: { user_id: existing.id },
      create: {
        user_id: existing.id,
        is_super: true,
        hospital_id: null,
        full_name: 'Super Admin',
      },
      update: {
        is_super: true,
        hospital_id: null,
        full_name: 'Super Admin',
      },
    });

    console.log('Upgraded to super admin:', existing.id);
    process.exit(0);
  }

  const hash = await bcrypt.hash(plainPassword, 10);
  const user = await prisma.users.create({
    data: {
      phone_number: phone,
      password: hash,
      role: 'admin',
    },
  });
  await prisma.admins.create({
    data: {
      user_id: user.id,
      is_super: true,
      hospital_id: null,
      full_name: 'Super Admin',
    },
  });
  console.log('Created super admin, user id:', user.id);
} finally {
  await prisma.$disconnect();
  await pool.end();
}
