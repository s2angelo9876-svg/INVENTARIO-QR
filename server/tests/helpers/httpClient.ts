import http from 'node:http';
import { Duplex } from 'node:stream';
import type { Express } from 'express';
import request from 'supertest';

interface MemorySocket extends Duplex {
  remoteAddress?: string;
  remoteFamily?: string;
  setTimeout: (msecs: number, cb?: () => void) => this;
  setNoDelay: (noDelay?: boolean) => this;
  setKeepAlive: (enable?: boolean, initialDelay?: number) => this;
  ref: () => this;
  unref: () => this;
}

function createMemorySocketPair(remoteAddress: string): [MemorySocket, MemorySocket] {
  let peerA: MemorySocket;
  let peerB: MemorySocket;

  const makeSide = (getPeer: () => MemorySocket): MemorySocket => {
    const sock = new Duplex({
      read() {},
      write(chunk, _enc, cb) {
        const peer = getPeer();
        if (!peer.destroyed) {
          peer.push(chunk);
        }
        cb();
      },
      final(cb) {
        const peer = getPeer();
        if (!peer.destroyed) {
          peer.push(null);
        }
        cb();
      },
      destroy(err, cb) {
        const peer = getPeer();
        if (peer && !peer.destroyed) {
          peer.destroy();
        }
        cb(err);
      },
    }) as MemorySocket;

    sock.remoteAddress = remoteAddress;
    sock.remoteFamily = remoteAddress.includes(':') ? 'IPv6' : 'IPv4';
    sock.setTimeout = () => sock;
    sock.setNoDelay = () => sock;
    sock.setKeepAlive = () => sock;
    sock.ref = () => sock;
    sock.unref = () => sock;
    return sock;
  };

  peerA = makeSide(() => peerB);
  peerB = makeSide(() => peerA);
  return [peerA, peerB];
}

export function createTestClient(app: Express, remoteAddress = '127.0.0.1') {
  const server = http.createServer(app);
  server.address = () => ({ address: '127.0.0.1', family: 'IPv4', port: 1 });

  const agent = new http.Agent({ keepAlive: false });
  agent.createConnection = () => {
    const [clientSock, serverSock] = createMemorySocketPair(remoteAddress);
    server.emit('connection', serverSock as unknown as import('node:net').Socket);
    return clientSock as unknown as import('node:net').Socket;
  };

  const base = request(server);
  return {
    get: (url: string) => base.get(url).agent(agent),
    post: (url: string) => base.post(url).agent(agent),
    put: (url: string) => base.put(url).agent(agent),
    patch: (url: string) => base.patch(url).agent(agent),
    delete: (url: string) => base.delete(url).agent(agent),
  };
}
