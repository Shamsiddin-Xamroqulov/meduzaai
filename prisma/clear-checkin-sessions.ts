/** Faqat check-in sessiyalari: Answers + PatientResponse (chat/faktlar cascade). */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from 'dotenv';
import { Pool } from 'pg';

config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  const answers = await prisma.answers.deleteMany({});
  const sessions = await prisma.patientResponse.deleteMany({});
  console.log(
    JSON.stringify(
      {
        deleted_answers: answers.count,
        deleted_patient_responses: sessions.count,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
