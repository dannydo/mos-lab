import { randomUUID } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import type { SocialRadarRealtimeEvent, SocialRadarRealtimeEventType } from '@mos-lab/shared';

interface ConnectedClient {
  id: string;
  staffId: number | null;
  reply: FastifyReply;
}

const HEARTBEAT_INTERVAL_MS = 20_000;

class AcademySocialRealtimeHub {
  private clients = new Map<string, ConnectedClient>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  public registerSseClient(reply: FastifyReply, staffId?: number | null): string {
    const clientId = `social-sse-${randomUUID().slice(0, 8)}`;

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const initial: SocialRadarRealtimeEvent = {
      id: `evt-${randomUUID().slice(0, 8)}`,
      type: 'HEARTBEAT',
      timestamp: new Date().toISOString(),
      actorStaffId: staffId ?? null,
      payload: { connected: true, clientId },
    };
    this.writeSseFrame(reply, initial);

    this.clients.set(clientId, {
      id: clientId,
      staffId: staffId ?? null,
      reply,
    });

    this.ensureHeartbeat();

    reply.raw.on('close', () => {
      this.clients.delete(clientId);
      if (this.clients.size === 0 && this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
    });

    return clientId;
  }

  public publish(input: {
    type: SocialRadarRealtimeEventType;
    questionId?: number | null;
    actorStaffId?: number | null;
    payload?: Record<string, unknown>;
  }): SocialRadarRealtimeEvent {
    const event: SocialRadarRealtimeEvent = {
      id: `evt-${Date.now()}-${randomUUID().slice(0, 6)}`,
      type: input.type,
      timestamp: new Date().toISOString(),
      questionId: input.questionId ?? null,
      actorStaffId: input.actorStaffId ?? null,
      payload: input.payload ?? {},
    };

    for (const [clientId, client] of this.clients) {
      const ok = this.writeSseFrame(client.reply, event);
      if (!ok) {
        this.clients.delete(clientId);
      }
    }

    return event;
  }

  public getConnectedCount(): number {
    return this.clients.size;
  }

  private writeSseFrame(reply: FastifyReply, event: SocialRadarRealtimeEvent): boolean {
    try {
      if (reply.raw.destroyed || reply.raw.writableEnded) return false;
      reply.raw.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      return true;
    } catch {
      return false;
    }
  }

  private ensureHeartbeat(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      const heartbeat: SocialRadarRealtimeEvent = {
        id: `hb-${Date.now()}`,
        type: 'HEARTBEAT',
        timestamp: new Date().toISOString(),
        payload: { clients: this.clients.size },
      };
      for (const [clientId, client] of this.clients) {
        if (!this.writeSseFrame(client.reply, heartbeat)) {
          this.clients.delete(clientId);
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();
  }
}

export const academySocialRealtimeHub = new AcademySocialRealtimeHub();
