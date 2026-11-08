// Redacting logger (FR-011): the API key never reaches a log line.
export interface Logger {
  error(msg: string, detail?: unknown): void;
  info(msg: string, detail?: unknown): void;
}

const BEARER = /Bearer\s+[^\s"',]+/gi;

export function createLogger(options: { sink: (line: string) => void; secrets?: () => (string | undefined)[] }): Logger {
  const redact = (text: string): string => {
    let out = text.replace(BEARER, 'Bearer [redacted]');
    const secrets = [process.env.OLLAMA_API_KEY, ...(options.secrets?.() ?? [])];
    for (const secret of secrets) {
      if (secret) out = out.split(secret).join('[redacted]');
    }
    return out;
  };
  const write = (level: string, msg: string, detail: unknown) => {
    const extra = detail === undefined ? '' : ` ${detail instanceof Error ? detail.message : typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
    options.sink(redact(`${new Date().toISOString()} ${level} ${msg}${extra}`));
  };
  return {
    error: (msg, detail) => write('ERROR', msg, detail),
    info: (msg, detail) => write('INFO', msg, detail),
  };
}
