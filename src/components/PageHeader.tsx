import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

export default function PageHeader({ title, back = "/", right }: { title: string; back?: string; right?: ReactNode }) {
  return (
    <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4">
      <div className="max-w-4xl lg:max-w-none mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to={back} className="mp-back p-1"><ArrowLeft className="w-5 h-5" /></Link>
          <h1 className="text-lg font-semibold">{title}</h1>
        </div>
        {right}
      </div>
    </header>
  );
}
