export const NOTE_SLUG_RE = /^[a-z]+-[a-z]+(?:-[2-9]\d*)?$/;

const ADJECTIVES = [
  "amber", "alpine", "anodized", "ash", "autumn", "azure",
  "basalt", "birch", "brushed", "bright", "bronze", "calm",
  "canyon", "cast", "cedar", "chalk", "clear", "clover",
  "coastal", "cobalt", "copper", "coral", "crisp", "cypress",
  "dawn", "deft", "dew", "drift", "dusk", "etched",
  "fair", "felt", "fern", "fine", "flint", "forest",
  "fresh", "frost", "gentle", "glazed", "golden", "granite",
  "harbor", "hazel", "honed", "indigo", "ivory", "jade",
  "juniper", "keen", "kiln", "knit", "lathed", "lichen",
  "light", "linen", "lucid", "lunar", "maple", "matte",
  "meadow", "mellow", "milled", "misty", "moss", "nimble",
  "north", "ochre", "olive", "opal", "paper", "pebble",
  "pewter", "pine", "plain", "prism", "pure", "quartz",
  "quiet", "rain", "river", "russet", "sage", "sand",
  "satin", "silver", "slate", "soft", "solar", "solid",
  "still", "stone", "sunny", "tidal", "velvet", "warm",
] as const;

const NOUNS = [
  "acorn", "anchor", "anvil", "arch", "atlas", "aurora",
  "badger", "badge", "beacon", "beam", "beetle", "bell",
  "bezel", "bloom", "bough", "breeze", "bridge", "brook",
  "buoy", "cairn", "cam", "canoe", "chime", "chisel",
  "chord", "cliff", "cloud", "coil", "comet", "compass",
  "cove", "crane", "creek", "crest", "cricket", "dial",
  "dove", "draft", "dune", "echo", "ember", "fawn",
  "finch", "fjord", "flute", "folio", "fox", "frame",
  "gauge", "gecko", "glade", "grove", "gull", "hare",
  "hearth", "heron", "hinge", "ibex", "iris", "jay",
  "keel", "kestrel", "knob", "lamp", "lantern", "lark",
  "latch", "leaf", "lens", "loom", "lynx", "marten",
  "mesa", "mica", "moth", "newt", "note", "oak",
  "oar", "orbit", "osprey", "otter", "owl", "pearl",
  "pedal", "petal", "pika", "pin", "plinth", "pulse",
  "reed", "reef", "ridge", "rivet", "robin", "sail",
] as const;

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Derive a deterministic sequence of candidate two-word slugs for a note ID:
 * 8 distinct `adj-noun` candidates followed by `adj-noun-2`..`adj-noun-9` fallbacks.
 */
export function deriveNoteSlugCandidates(id: string): string[] {
  const seen = new Set<string>();
  const primaryPairs: string[] = [];

  for (let i = 0; primaryPairs.length < 8 && i < 32; i++) {
    const h1 = fnv1a32(`${id}:adj:${i}`);
    const h2 = fnv1a32(`${id}:noun:${i}`);
    const slug = `${ADJECTIVES[h1 % ADJECTIVES.length]}-${NOUNS[h2 % NOUNS.length]}`;
    if (!seen.has(slug)) {
      seen.add(slug);
      primaryPairs.push(slug);
    }
  }

  const base = primaryPairs[0];
  const candidates = [...primaryPairs];
  for (let n = 2; n <= 9; n++) {
    candidates.push(`${base}-${n}`);
  }

  return candidates;
}
