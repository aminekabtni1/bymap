const templates = [
  [
    "شنوة أحسن قهوة للقراية في #؟",
    "فما شكون لقى مفاتيح بحذى محطة #؟",
    "شكون يحب يلعب كورة غدوة في #؟",
    "نبيع بسكلات مستعملة في #، حالتها باهية",
    "وين نلقى كسكسي بالحوت نهار الجمعة في #؟",
    "نحب نمشي للفاك من #، شكون يشاركني تاكسي؟",
    "ورشة تصوير للصغار نهار الأحد في #، الدخول بلاش",
    "شكون يعرف نجار باهي في #؟",
    "فما نادي مطالعة في #؟ نحب نشارك",
    "نظافة الحومة نهار السبت في #، جيبوا قفازات",
    "قداش آخر كار تعدي من # الليلة؟",
    "نلوج على كتب سنة أولى هندسة في #",
  ],
  [
    "Qui connaît une bonne pâtisserie à # ?",
    "Je donne mes anciens cours de maths à #.",
    "Match amical samedi à #, il manque un gardien.",
    "Atelier de poterie à # dimanche matin, pensez au tablier !",
    "Trouvé un sac de sport à #. Décrivez la couleur pour le récupérer.",
    "Quelle ligne dessert # après 19 h ?",
    "Notre librairie de # propose deux romans pour le prix d’un ce samedi.",
    "Je cherche un bureau pliable à #, budget étudiant.",
    "On révise les examens ensemble à # demain ?",
    "Petit marché des artisans à # ce week-end.",
    "Départ de # à 8 h pour la fac, deux places libres.",
  ],
  [
    "Any quiet cafés with sockets around #?",
    "Looking for a study partner near # this week.",
    "Free film screening in # on Friday. Bring a cushion!",
    "Anyone selling a used guitar around #?",
    "Morning run in # tomorrow. Beginners welcome!",
    "Where can I get my bike fixed in #?",
  ],
  [
    "Chkoun mechi mel # lel fac ghodwa?",
    "Famma terrain libre fi # ce soir?",
    "Nlawej 3la colocation fi #, 9rib lel station.",
    "Win nal9a mlewi behi fi #?",
  ],
];
const flagged = [
  [
    "آخر فرصة في #، تخفيضات كل ساعة! عاودوا انشروا الإعلان!",
    "ربحت قفة من # من غير قرعة، يلزم تسبق معلوم الحجز!",
    "اللي موش من # ما عندوش بلاصة معانا في الفريق.",
  ],
  [
    "Promo flash à # ! Je remets cette annonce chaque heure !",
    "Tablette offerte à #, seuls les frais de réservation sont payants.",
    "Les nouveaux du quartier de # ne devraient pas participer au tournoi.",
  ],
  [
    "Sale in #! Reposting every hour until everything sells!",
    "Guaranteed prize in # with a small advance fee.",
    "Newcomers in # should stay out of our club.",
  ],
  [
    "Promo fi #! Partagez partout, kol se3a!",
    "Rbe7t cadeau fi # ama lezmek tkhalles 9bal!",
    "Elli moch men # ma yel3abch m3ana.",
  ],
];
export function message(
  index: number,
  zone: string,
  flag: number,
  random: (n: number) => number,
) {
  const slot = (index * 17) % 20;
  const language = slot < 8 ? 0 : slot < 15 ? 1 : slot < 18 ? 2 : 3;
  const choices = item(templates, language);
  const text =
    flag < 0
      ? item(choices, random(choices.length))
      : item(item(flagged, language), flag);
  return text.replace("#", zone);
}
import { item } from "./common.js";
