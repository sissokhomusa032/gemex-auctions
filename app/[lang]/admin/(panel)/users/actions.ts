"use server";

import { getAdmin } from "@/lib/admin";
import { activateUsers, createUser, deactivateUsers, deleteUsers, resetPasswords, roles, updateUser, verifyUsers, type Role } from "@/lib/users";
import { clean, isValid, type Field } from "@/lib/validation";

export type SaveUser = "ok" | "exists" | "missing" | "server" | Field;
export type UserChange = "done" | "partial" | "failed";
export type UserAction = "activate" | "deactivate" | "verify" | "reset" | "delete";

const changes = { activate: activateUsers, deactivate: deactivateUsers, verify: verifyUsers, reset: resetPasswords, delete: deleteUsers };
const isId = (value: number) => Number.isSafeInteger(value) && value > 0;
const log = (what: string, error: unknown) => console.error(`${what} failed:`, (error as { code?: string }).code);

export async function saveUser(id: number, form: FormData): Promise<SaveUser> {
  const admin = await getAdmin();
  if (!admin) return "server";
  const read = (name: Field) => clean[name](String(form.get(name) ?? ""));
  const role = String(form.get("role")) as Role;
  if (!roles.includes(role)) return "server";
  const values = { name: read("name"), email: read("email"), phone: read("phone"), nida: read("nida"), role: id === admin.id ? "admin" as const : role };
  const password = read("password");
  const required: Field[] = id ? ["name", "email"] : ["name", "email", "phone", "nida", "password"];
  if (id && values.phone) required.push("phone");
  if (id && values.nida) required.push("nida");
  const all = { ...values, password };
  const bad = required.find((name) => !isValid[name](all[name]));
  if (bad) return bad;
  try {
    if (!id) return await createUser(values, password, admin.id);
    return isId(id) ? await updateUser(id, values, admin.id) : "missing";
  } catch (error) {
    log("User save", error);
    return "server";
  }
}

export async function changeUsers(action: UserAction, ids: number[]): Promise<UserChange> {
  const admin = await getAdmin();
  if (!admin || !Object.hasOwn(changes, action) || !Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(isId)) return "failed";
  const others = ids.filter((id) => id !== admin.id);
  if (!others.length) return "partial";
  try {
    return (await changes[action](others, admin.id)) < ids.length ? "partial" : "done";
  } catch (error) {
    log("User change", error);
  }
  return "failed";
}
