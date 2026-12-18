import { useState } from "react";
import { ArrowLeft, Clock } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { useWorkflowDispatch } from "@/engine/WorkflowProvider";
import { PROGRAM } from "@/portals/patient/config/branding";

/**
 * "Ongoing support" (Standard, after delivery). Two sample articles. Opening either sends VIEW_ARTICLES. The drug's name comes
 * from the brand, so the copy is the same for every client.
 */
const articles = (drug: string) => [
  {
    title: "Managing common side effects",
    readTime: "3 min read",
    body: `Most people tolerate ${drug} well, but mild side effects like headache, nausea, or fatigue can show up in the first couple of weeks. Taking your dose with food, staying hydrated, and sticking to a consistent time of day all help. If a side effect feels severe or doesn't ease up after two weeks, call your care team instead of stopping the medication on your own. Abruptly stopping can be worse than the side effect itself.`,
  },
  {
    title: "Staying on therapy long-term",
    readTime: "4 min read",
    body: "The biggest reason therapy stops working isn't the medication. It's missed doses. Pairing your dose with an existing habit (breakfast, brushing your teeth) makes it easier to remember than relying on willpower alone. Your program also checks in periodically to catch early signs you might be falling off track, so a missed refill or a skipped check-in isn't the end of the road. Reach back out and your care team will help you get back on schedule.",
  },
];

const BACK = "w-9 h-9 rounded-full bg-arx-sky/40 flex items-center justify-center hover:bg-arx-primary hover:text-arx-on-primary transition-colors text-arx-primary mb-3";

export default function Articles() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const list = articles(PROGRAM.drugDisplayName || PROGRAM.name);

  const handleOpen = (i: number) => {
    setOpenIndex(i);
    dispatch("VIEW_ARTICLES", { portal: "patient" });
  };

  if (openIndex !== null) {
    const article = list[openIndex];
    return (
      <main className="flex-grow bg-arx-white min-h-full">
        <div className="max-w-lg mx-auto px-5 py-3">
          <button onClick={() => setOpenIndex(null)} className={BACK} aria-label="Back to articles">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-2xl font-bold text-arx-slate mb-2 leading-snug">{article.title}</h1>
          <div className="flex items-center gap-1.5 text-xs text-arx-body-copy mb-5">
            <Clock className="w-3.5 h-3.5" />
            <span>{article.readTime}</span>
          </div>
          <p className="text-sm leading-relaxed text-arx-body-copy">{article.body}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-grow bg-arx-white min-h-full">
      <div className="max-w-lg mx-auto px-5 py-3">
        <button onClick={() => navigate("/medication-delivered")} className={BACK} aria-label="Go back">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-2xl font-bold text-arx-slate mb-1">Ongoing support</h1>
        <p className="text-sm text-arx-body-copy mb-5">Tips on staying on therapy and managing side effects.</p>

        <div className="space-y-3">
          {list.map((article, i) => (
            <button
              key={article.title}
              onClick={() => handleOpen(i)}
              className="w-full text-left bg-arx-white rounded-2xl border border-arx-borders p-5 hover:border-arx-primary transition-colors"
            >
              <h2 className="font-bold text-arx-slate mb-1.5">{article.title}</h2>
              <div className="flex items-center gap-1.5 text-xs text-arx-body-copy">
                <Clock className="w-3.5 h-3.5" />
                <span>{article.readTime}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
