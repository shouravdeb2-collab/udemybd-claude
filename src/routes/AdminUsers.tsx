import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

type UserRow = { id: string; email: string; full_name: string; role: string; is_active: boolean };

// Prefilled for new employees only, never for admins. Employees can't
// change their own password, so it stays until an admin changes it.
const DEFAULT_EMPLOYEE_PASSWORD = "123456";
const EMPTY_FORM = { email: "", full_name: "", password: DEFAULT_EMPLOYEE_PASSWORD, role: "employee" };

const nameFromEmail = (email: string) => email.split("@")[0].trim();

export function AdminUsers() {
  const qc = useQueryClient();
  const { data: users } = useQuery<UserRow[]>({ queryKey: ["admin-users"], queryFn: api.listUsers });

  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState("");

  // Keep the name in step with the email until the admin types their own.
  const changeEmail = (email: string) =>
    setForm((f) => ({
      ...f,
      email,
      full_name: f.full_name === nameFromEmail(f.email) ? nameFromEmail(email) : f.full_name,
    }));

  const changeRole = (role: string) =>
    setForm((f) => {
      let password = f.password;
      if (role === "admin" && password === DEFAULT_EMPLOYEE_PASSWORD) password = "";
      if (role === "employee" && password === "") password = DEFAULT_EMPLOYEE_PASSWORD;
      return { ...f, role, password };
    });

  const createUser = useMutation({
    mutationFn: () => api.createUser(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      setForm(EMPTY_FORM);
    },
    onError: (e) => setError((e as Error).message),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => api.updateUser(id, { is_active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-users"] }),
  });

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="font-medium mb-4">Add employee</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            createUser.mutate();
          }}
          className="grid sm:grid-cols-4 gap-3"
        >
          <input
            placeholder="Email"
            type="email"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.email}
            onChange={(e) => changeEmail(e.target.value)}
            required
          />
          <input
            placeholder="Full name"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            required
          />
          <input
            placeholder="Password"
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <select
            className="rounded-md bg-black/30 border border-white/15 px-3 py-2"
            value={form.role}
            onChange={(e) => changeRole(e.target.value)}
          >
            <option value="employee">Employee</option>
            <option value="admin">Admin</option>
          </select>
          <button className="sm:col-span-4 rounded-md bg-indigo-600 hover:bg-indigo-500 py-2 text-sm font-medium">
            Add employee
          </button>
        </form>
        {error && <p className="text-sm text-red-400 mt-2">{error}</p>}
      </section>

      <section className="rounded-xl border border-white/10 bg-white/5">
        <table className="w-full text-sm">
          <thead className="text-white/50 text-left">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {users?.map((u) => (
              <tr key={u.id} className="border-t border-white/10">
                <td className="px-4 py-3">{u.full_name}</td>
                <td className="px-4 py-3 text-white/70">{u.email}</td>
                <td className="px-4 py-3">{u.role}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => toggleActive.mutate({ id: u.id, is_active: !u.is_active })}
                    className={u.is_active ? "text-emerald-400" : "text-white/40"}
                  >
                    {u.is_active ? "Active" : "Disabled"}
                  </button>
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => remove.mutate(u.id)} className="text-red-400 hover:text-red-300">
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
