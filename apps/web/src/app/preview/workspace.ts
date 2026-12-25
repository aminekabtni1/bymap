import {
  ChangeDetectionStrategy,
  Component,
  computed,
  signal,
  output,
} from "@angular/core";
import {
  LucideMapPin,
  LucideChevronRight,
  LucideFlag,
  LucideInbox,
  LucideBlocks,
  LucideArrowLeft,
  LucideRotateCcw,
} from "@lucide/angular";
import { Badge, Card, Heading, Empty } from "../shared/ui/display";
import { Button } from "../shared/ui/button";
const samples = [
  [
    "Tunis",
    "Scam",
    "Yasmine B.",
    "YB",
    "À louer à La Marsa, à deux pas de la plage ! Réservez votre week-end dès maintenant. Acompte demandé par message privé.",
    "fr",
  ],
  [
    "Sousse",
    "Spam",
    "Sami K.",
    "SK",
    "عرض خاص اليوم في سوسة! اشري زوز قهاوي والثالثة بلاش.",
    "ar",
  ],
  [
    "Sfax",
    "Other",
    "Inès M.",
    "IM",
    "Quelqu’un a trouvé un sac bleu près du marché central ?",
    "fr",
  ],
  [
    "Mahdia",
    "Spam",
    "Nour A.",
    "NA",
    "تخفيضات في جميع المحلات قرب الميناء، اليوم فقط!",
    "ar",
  ],
  [
    "Sidi Bouzid",
    "Scam",
    "Amel D.",
    "AD",
    "Réservez votre stand au marché du dimanche par message privé.",
    "fr",
  ],
  [
    "Tunis",
    "Hateful content",
    "Malek G.",
    "MG",
    "Discussion signalée dans le groupe de quartier.",
    "fr",
  ],
  [
    "Sousse",
    "Other",
    "Lina H.",
    "LH",
    "شكون يعرف وقتاش تحل المكتبة غدوة؟",
    "ar",
  ],
  [
    "Mahdia",
    "Spam",
    "Ahmed F.",
    "AF",
    "Dernières places pour la balade en mer.",
    "fr",
  ],
  [
    "Sfax",
    "Other",
    "Omar T.",
    "OT",
    "Is the bus to the city centre still running?",
    "en",
  ],
] as const;
const rows = samples.map(([city, reason, name, initials, text, lang], i) => ({
  city,
  reason,
  name,
  initials,
  text,
  lang,
  id: 1038 + i,
  age: ["2h 15m", "1h 52m", "1h 20m", "58m", "42m", "30m", "24m", "16m", "8m"][
    i
  ],
  status: i < 7 ? "Open" : "Closed",
  count: i === 0 ? 5 : 1,
}));
@Component({
  selector: "app-workspace",
  imports: [
    LucideArrowLeft,
    LucideRotateCcw,
    LucideBlocks,
    LucideFlag,
    LucideMapPin,
    LucideChevronRight,
    LucideInbox,
    Button,
    Card,
    Heading,
    Badge,
    Empty,
  ],
  templateUrl: "./workspace.html",
  styleUrl: "./workspace.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Workspace {
  readonly library = output<void>();
  readonly filters = ["status", "city", "reason"] as const;
  readonly choices = this.filters.map((key) => ({
    key,
    label: { status: "Status", city: "City", reason: "Reason" }[key],
    values: [...new Set(rows.map((r) => r[key]))],
  }));
  readonly defaults = { status: "Open", city: "", reason: "" };
  readonly values = signal(this.defaults);
  readonly visible = computed(() =>
    rows.filter((row) =>
      this.filters.every(
        (k) => !this.values()[k] || row[k] === this.values()[k],
      ),
    ),
  );
  readonly selected = signal<number | null>(null);
  readonly current = computed(
    () =>
      this.visible().find((row) => row.id === this.selected()) ??
      this.visible()[0],
  );
  reset() {
    this.values.set(this.defaults);
    this.selected.set(null);
  }
  filter(key: (typeof this.filters)[number], value: string) {
    this.values.update((v) => ({ ...v, [key]: value }));
    this.selected.set(null);
  }
  open(id: number) {
    this.selected.set(id);
    if (matchMedia("(max-width:899px)").matches)
      requestAnimationFrame(() => document.getElementById("back")?.focus());
  }
  back() {
    const id = this.selected();
    this.selected.set(null);
    requestAnimationFrame(() =>
      document.getElementById("report-" + id)?.focus(),
    );
  }
}
