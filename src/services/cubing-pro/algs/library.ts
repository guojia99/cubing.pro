import { AuthHeader } from "../auth/token";
import { Request } from "../request";

export interface Formula {
  title: string;
  cube: string;
  setup: string | null;
  solutions: string[];
  tags: string[];
  notes: string;
}
export interface Entry {
  id: string;
  data: Formula;
  revision?: string;
}
export interface Usage {
  used: number;
  total: number;
  remaining: number;
}
export interface Snapshot {
  id: string;
  data: Omit<Formula, "notes">;
}
export interface Publication extends Snapshot {
  authorId: number;
  author: string;
  votes: number;
  publishedAt: string;
}
export interface Reactions {
  favorites: Snapshot[];
  votes: string[];
}

type Result<T> = { data: T };
const auth = () => ({ headers: AuthHeader() });
const base = "/user/formula-library";
const shared = "/user/shared-formulas";
const quotaPath = (id: number) => "/admin/users/" + id + "/formula-quota";
export async function quota(id: number, total?: number) {
  const path = quotaPath(id);
  const result =
    total === undefined
      ? await Request.get<Result<Usage>>(path, auth())
      : await Request.put<Result<Usage>>(path, { total }, auth());
  return result.data.data;
}
export async function getLibrary() {
  return (await Request.get<Result<{ items: Entry[]; usage: Usage }>>(base, auth())).data.data;
}
export async function saveEntry({ id, data, revision }: Entry) {
  return (await Request.put<Result<{ item: Entry; usage: Usage }>>(base + "/" + id, { data, revision }, auth())).data
    .data;
}
export async function deleteEntry({ id, revision }: Entry) {
  return (await Request.delete<Result<{ usage: Usage }>>(base + "/" + id, { ...auth(), params: { revision } })).data
    .data;
}
export async function publish({ id, revision }: Entry) {
  return (await Request.post<Result<{ id: string }>>(base + "/" + id + "/publish", { revision }, auth())).data.data;
}
export async function publications(page: number, q: string, id?: string, author?: number) {
  const path = "/public/shared-formulas" + (id ? "/" + encodeURIComponent(id) : "");
  return (await Request.get<Result<{ items: Publication[]; total: number }>>(path, { params: { page, q, author } }))
    .data.data;
}
export async function getReactions() {
  return (await Request.get<Result<Reactions>>(shared + "/reactions", auth())).data.data;
}
export function react(id: string, kind: "vote" | "favorite", active: boolean) {
  const path = shared + "/" + id + "/" + kind;
  return active ? Request.delete(path, auth()) : Request.put(path, {}, auth());
}
export function withdraw(id: string, moderate: boolean) {
  return Request.delete((moderate ? "/admin/shared-formulas/" : shared + "/") + id, auth());
}
