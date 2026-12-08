import { useEffect, useState } from "react";
import { Save, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/providers/trpc";

const FIELDS = [
  { key: "tonGlosu", label: "Tone of voice marki", rows: 3 },
  { key: "grupaDocelowa", label: "Do kogo piszemy", rows: 3 },
  { key: "zakazaneSlowa", label: "Słowa, których AI ma nie używać (po przecinku)", rows: 2 },
];

/** Teksty, z których AI korzysta przy pisaniu opisów. */
export default function BrandPanel({ admin }: { admin: boolean }) {
  const { data } = trpc.settings.get.useQuery();
  const save = trpc.settings.save.useMutation();
  const [v, setV] = useState<Record<string, string>>({});
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (data) setV(Object.fromEntries(FIELDS.map((f) => [f.key, data[f.key] || ""])));
  }, [data]);

  return (
    <Card className="bg-white">
      <CardContent className="p-4 space-y-3">
        <p className="text-sm text-stone-600">Z tych tekstów korzysta AI przy pisaniu opisów do sklepu, na Facebooka i Instagram.</p>
        {FIELDS.map((f) => (
          <div key={f.key}>
            <Label className="text-xs text-stone-500">{f.label}</Label>
            <Textarea className="mt-1" rows={f.rows} value={v[f.key] || ""} disabled={!admin}
              onChange={(e) => { setV({ ...v, [f.key]: e.target.value }); setOk(false); }} />
          </div>
        ))}
        {save.error && <p className="text-sm text-red-600">{String(save.error.message)}</p>}
        {admin && (
          <Button className="w-full" disabled={save.isPending} onClick={() => save.mutateAsync({ values: v }).then(() => setOk(true))}>
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            {ok ? "Zapisano" : "Zapisz"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
