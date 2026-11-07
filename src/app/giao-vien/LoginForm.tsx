"use client";

import { useActionState } from "react";
import { login } from "./actions";

export default function LoginForm({
  notConfigured,
  schoolName,
}: {
  notConfigured: boolean;
  schoolName?: string;
}) {
  const [error, action, pending] = useActionState(login, null);

  return (
    <form action={action} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-lg ring-1 ring-slate-200">
      {schoolName && (
        <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-indigo-600">
          {schoolName}
        </p>
      )}
      <h1 className="text-center text-xl font-bold text-slate-800">Đăng nhập giáo viên</h1>
      <p className="mt-1.5 text-center text-sm text-slate-500">
        Nhập tài khoản quản trị hoặc tài khoản nhóm phụ trách
      </p>

      {notConfigured ? (
        <p className="mt-6 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Chưa có tài khoản nào được cấu hình cho trường này.
        </p>
      ) : (
        <>
          <div className="mt-6 space-y-4">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-slate-700">
                Tên đăng nhập
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                autoFocus
                autoComplete="username"
                placeholder="Nhập tên đăng nhập"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
                Mật khẩu
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              />
            </div>
          </div>

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

          <button
            disabled={pending}
            className="mt-5 w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {pending ? "Đang kiểm tra..." : "Đăng nhập"}
          </button>
        </>
      )}
    </form>
  );
}
