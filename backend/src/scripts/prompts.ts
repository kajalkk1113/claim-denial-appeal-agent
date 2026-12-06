import { createInterface } from 'node:readline/promises';
import { StringDecoder } from 'node:string_decoder';

export class AdminCliError extends Error {}

export function reportCliError(context: string, error: unknown): void {
  const detail = error instanceof AdminCliError
    ? error.message
    : error instanceof Error
      ? error.name
      : 'Unknown error';
  console.error(`${context}: ${detail}`);
}

export async function promptLine(question: string): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question(question);
  } finally {
    prompt.close();
  }
}

export async function promptSecret(question: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) {
    throw new AdminCliError('Run this command from an interactive terminal.');
  }

  const wasRaw = input.isRaw;
  const decoder = new StringDecoder('utf8');
  let secret = '';

  process.stdout.write(question);
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      input.off('data', onData);
      input.off('end', onEnd);
      input.setRawMode(wasRaw);
      input.pause();
      process.stdout.write('\n');
    };

    const onEnd = () => {
      cleanup();
      reject(new Error('Secret prompt ended before input was received.'));
    };

    const onData = (chunk: Buffer | string) => {
      const characters = typeof chunk === 'string' ? chunk : decoder.write(chunk);
      for (const character of characters) {
        if (character === '\r' || character === '\n') {
          cleanup();
          resolve(secret);
          return;
        }
        if (character === '\u0003' || character === '\u0004') {
          cleanup();
          reject(new AdminCliError('Prompt cancelled.'));
          return;
        }
        if (character === '\u007f' || character === '\b') {
          secret = Array.from(secret).slice(0, -1).join('');
        } else if (character >= ' ') {
          secret += character;
        }
      }
    };

    input.on('data', onData);
    input.once('end', onEnd);
  });
}
