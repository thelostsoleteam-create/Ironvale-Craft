import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Request, Response } from 'express';
import { getApiApp } from '../server.ts';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApiApp();
  await new Promise<void>((resolve) => {
    res.on('finish', resolve);
    res.on('close', resolve);
    app(req as Request, res as Response);
  });
}
