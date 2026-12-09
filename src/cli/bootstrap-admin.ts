import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';

function getArgValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

async function promptHidden(promptText: string): Promise<string> {
  if (!stdin.isTTY) {
    throw new Error(
      'Interactive TTY required for password prompt (or set BOOTSTRAP_ADMIN_PASSWORD locally).',
    );
  }

  return new Promise((resolve, reject) => {
    stdout.write(promptText);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    let value = '';
    const onData = (chunk: Buffer) => {
      const char = chunk.toString('utf8');
      if (char === '\r' || char === '\n') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
        return;
      }
      if (char === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        reject(new Error('Aborted by user'));
        return;
      }
      if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1);
        return;
      }
      value += char;
    };

    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not defined');
  }

  const rl = createInterface({ input: stdin, output: stdout });
  let email = getArgValue('--email')?.trim().toLowerCase();
  let fullName = getArgValue('--name')?.trim();

  try {
    if (!email) {
      email = (await rl.question('Super Admin Email: ')).trim().toLowerCase();
    }
    if (!fullName) {
      fullName = (await rl.question('Full Name: ')).trim();
    }
  } finally {
    rl.close();
  }

  if (!email || !email.includes('@')) {
    throw new Error('A valid email address is required.');
  }
  if (!fullName || fullName.length < 2) {
    throw new Error('Full name (at least 2 characters) is required.');
  }

  const envPassword = process.env['BOOTSTRAP_ADMIN_PASSWORD'];
  const password =
    envPassword && envPassword.length > 0
      ? envPassword
      : await promptHidden('Password (min 12 chars): ');

  if (password.length < 12) {
    throw new Error('Password must be at least 12 characters long.');
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    const existing = await prisma.adminUser.findUnique({ where: { email } });
    const admin = await prisma.adminUser.upsert({
      where: { email },
      update: {
        fullName,
        passwordHash,
        role: 'SUPER_ADMIN',
        isActive: true,
      },
      create: {
        email,
        fullName,
        passwordHash,
        role: 'SUPER_ADMIN',
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: existing ? 'UPDATE' : 'CREATE',
        entityType: 'AdminUser',
        entityId: admin.id,
        metadata: { source: 'cli:bootstrap-admin', role: 'SUPER_ADMIN' },
      },
    });

    console.log(
      `Bootstrap complete: ${admin.email} (${admin.role}, id=${admin.id})`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Admin bootstrap failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
