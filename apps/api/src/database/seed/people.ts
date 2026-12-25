import { City, Zone } from "../../modules/geography/models.js";
import { User } from "../../modules/users/user.js";
import { Staff } from "../../modules/staff/staff.js";
import { hashPassword } from "../../modules/staff/password.js";
import { day, item, oid, timestamps } from "./common.js";
const places = [
  ["Tunis", "Centre Ville", "El Menzah", "El Manar", "La Marsa"],
  ["Sousse", "Sahloul", "Khezama", "Hammam Sousse", "Boujaafar"],
  [
    "Sfax",
    "Centre Ville",
    "Sakiet Ezzit",
    "Sakiet Eddaier",
    "Route de l'Aéroport",
  ],
  ["Mahdia", "Hiboun", "Borj Erras", "Zouila", "Corniche"],
  [
    "Sidi Bouzid",
    "Centre Ville",
    "Cité Ennour",
    "Cité El Khadhra",
    "Cité El Amal",
  ],
] as const;
const names =
  "آمنة ياسين سارة مروان ريم مهدي درة أنيس إيناس حسام Amélie Inès Raouf Yassine Ons Cyrine Mehdi Nour Kais Sarra Mariem Bilel Aymen Salma Fériel".split(
    " ",
  );
function slug(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, "-");
}
export function people(end: number) {
  const dates = timestamps(end - 120 * day);
  const cities = places.map(
    ([name], i) =>
      new City({ _id: oid(1, i), name, slug: slug(name), ...dates }),
  );
  const zones = places.flatMap(([, ...names], i) =>
    names.map(
      (name, j) =>
        new Zone({
          _id: oid(2, i * 4 + j),
          cityId: oid(1, i),
          name,
          slug: slug(name),
          ...dates,
        }),
    ),
  );
  const users = Array.from({ length: 100 }, (_, i) => {
    const zone = item(zones, i < 80 ? i : i - 80 < 8 ? i - 80 : i - 88);
    const suffix = item(
      i % 25 < 10 ? ["ب", "م", "س", "ع"] : ["B", "M", "S", "A"],
      Math.floor(i / 25),
    );
    return new User({
      _id: oid(3, i),
      cityId: zone.cityId,
      zoneId: zone._id,
      alias: item(names, i) + " " + suffix + ".",
      ...timestamps(end - (110 - (i % 50)) * day),
    });
  });
  return { cities, zones, users };
}
export async function operators(
  end: number,
  passwords: readonly [string, string],
) {
  return Promise.all(
    (["admin", "moderator"] as const).map(
      async (role, i) =>
        new Staff({
          _id: oid(4, i),
          username: role,
          role,
          displayName: i ? "Modération locale" : "Administration locale",
          passwordHash: await hashPassword(item(passwords, i)),
          ...timestamps(end - 100 * day),
        }),
    ),
  );
}
