"use client";

import { useActionState } from "react";
import { login } from "./actions";

export default function LoginForm({ notConfigured }: { notConfigured: boolean }) {
  const [error, action, pending] = useActionState(login, null);

  return (
    <form action={action} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-lg ring-1 ring-slate-200">
      <div className="text-center text-4xl">👩‍🏫</div>
      <h1 className="mt-3 text-center text-xl font-bold text-slate-800">Đăng nhập giáo viên</h1>

      {notConfigured ? (
        <p className="mt-6 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Quản trị viên chưa đặt biến môi trường <code>TEACHER_PASSWORD</code>.
        </p>
      ) : (
        <>
          <input
            name="password"
            type="password"
            required
            autoFocus
            placeholder="Mật khẩu"
            className="mt-6 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <button
            disabled={pending}
            className="mt-4 w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {pending ? "Đang kiểm tra..." : "Đăng nhập"}
          </button>
        </>
      )}
    </form>
  );
}
