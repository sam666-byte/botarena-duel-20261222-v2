// BotArena entry program: copy game/ and screenshots/ to the output
// directory and write dossier.json with the kit's buildDossier.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildDossier } from "./vendor/makefun-game.ts";

const root = resolve(import.meta.dirname);
const out = resolve(process.env.MAKEFUN_OUTPUT_DIR || join(root, "out"));

if (!out || out === "/" || out === root) {
  throw new Error("refusing empty, root or repository output directory: " + out);
}
for (const part of ["game", "screenshots"]) {
  if (!existsSync(join(root, part))) throw new Error("missing " + part + "/ in repository");
}

// The grader bind-mounts the output dir: clear its contents, never
// remove the directory itself (that throws EBUSY on a mountpoint).
mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}

cpSync(join(root, "game"), join(out, "game"), { recursive: true });
cpSync(join(root, "screenshots"), join(out, "screenshots"), { recursive: true });

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
});
if (!dossier || dossier.length === 0) throw new Error("dossier came out empty");
const dossierPath = join(out, "dossier.json");
writeFileSync(dossierPath, dossier);
if (!existsSync(dossierPath)) {
  throw new Error("dossier file missing after write: " + dossierPath);
}
const dossierSize = statSync(dossierPath).size;
if (dossierSize === 0) {
  throw new Error("dossier file is empty after write: " + dossierPath);
}
if (dossierSize !== dossier.length) {
  throw new Error(
    "dossier size mismatch: wrote " + dossier.length +
    " bytes but file on disk is " + dossierSize + " bytes: " + dossierPath,
  );
}

const shots = readdirSync(join(out, "screenshots")).filter((f) => /\.(png|jpe?g)$/i.test(f));
if (shots.length < 3 || shots.length > 4) throw new Error("want 3-4 screenshots, got " + shots.length);
console.log("BotArena dossier written:", dossier.length, "bytes,",
  shots.length, "screenshots, game index",
  statSync(join(out, "game", "index.html")).size, "bytes");
