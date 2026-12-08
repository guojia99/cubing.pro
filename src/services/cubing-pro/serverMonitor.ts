import { AuthHeader } from "./auth/token";
import { Request } from "./request";

export type Capacity = {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usedPercent: number;
};

export type DiskUsage = Capacity & { mount: string };

export type DatabaseUsage = {
  sizeBytes: number | null;
  openConnections: number;
  inUseConnections: number;
};

export type ServerSample = {
  sampledAt: string;
  cpuPercent: number | null;
  logicalCpus: number;
  memory: Capacity | null;
  load: { one: number; five: number; fifteen: number } | null;
  disks: DiskUsage[];
  businessDatabase: DatabaseUsage | null;
  wcaDatabase: DatabaseUsage | null;
  hostUptimeSeconds: number | null;
  goHeapBytes: number;
  goroutines: number;
};

export type ServerCurrent = ServerSample & { hostname: string };
export const serverMonitorRanges = ["1h", "6h", "24h", "7d", "14d"] as const;
export type ServerMonitorRange = (typeof serverMonitorRanges)[number];
export type ServerHistory = {
  hostname: string;
  from: string;
  to: string;
  intervalSeconds: number;
  samples: ServerSample[];
};

const path = "/admin/server-monitor";
type Envelope<T> = { data: T };

function isSample(sample: ServerSample | undefined): sample is ServerSample {
  return Boolean(sample && Number.isFinite(Date.parse(sample.sampledAt)) && Array.isArray(sample.disks));
}

export async function getServerCurrent(signal: AbortSignal): Promise<ServerCurrent> {
  const { data } = await Request.get<Envelope<ServerCurrent>>(`${path}/current`, {
    headers: AuthHeader(), timeout: 10000, signal,
  });
  const current = data?.data;
  if (!isSample(current) || !current.hostname) throw new Error("Invalid server monitor snapshot");
  return current;
}

export async function getServerHistory(range: ServerMonitorRange, signal: AbortSignal): Promise<ServerHistory> {
  const { data } = await Request.get<Envelope<ServerHistory>>(`${path}/history`, {
    headers: AuthHeader(), params: { range }, timeout: 10000, signal,
  });
  const history = data?.data;
  if (!history?.hostname || !Array.isArray(history.samples) || !history.samples.every(isSample) ||
    !Number.isSafeInteger(history.intervalSeconds) || history.intervalSeconds <= 0 ||
    !(Date.parse(history.from) <= Date.parse(history.to))) throw new Error("Invalid server monitor history");
  return history;
}
