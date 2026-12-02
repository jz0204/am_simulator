// Keep outfit features independent. The original four presets also occur in
// saved browser preferences and in messages from older multiplayer clients.
export const wardrobe = {
  variant: ["Maroon cap", "Ponytail", "Short curls", "Bob cut"],
  skin: [
    "Warm beige",
    "Deep bronze",
    "Peach",
    "Golden tan",
    "Espresso",
    "Porcelain",
  ],
  hair: ["Espresso", "Soft black", "Chestnut", "Copper", "Honey blond"],
  pack: ["Forest", "Sienna", "Navy", "Walnut"],
  fit: ["Straight", "Tapered", "Broad"],
  top: ["Campus tee", "Varsity jacket", "Sleeveless knit"],
  bottom: ["Straight jeans", "Chino shorts", "Pleated skirt"],
};
export const shirtColors = {
  "#732f40": "Aggie maroon",
  "#d6bd96": "Sandstone",
  "#496c85": "Denim blue",
  "#536c4b": "Live oak",
  "#e8ccce": "Dusty rose",
  "#4b454b": "Charcoal",
};
export const hairColors = [
  "#3b2a25",
  "#302422",
  "#5c4131",
  "#93482e",
  "#c49862",
];
export const skinTones = [
  "#bf8867",
  "#8d5b42",
  "#d6a485",
  "#a67151",
  "#674338",
  "#e6beaa",
];

export function normalizeLook(value = {}) {
  const choice = (key, fallback = 0) => {
    const index = Number(value?.[key]);
    return value?.[key] != null &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < wardrobe[key].length
      ? index
      : fallback;
  };
  const original = choice("variant");
  const oldCurls = original === 3 && value?.skin == null;
  return {
    variant: oldCurls ? 2 : original,
    shirt:
      typeof value?.shirt === "string" && /^#[0-9a-f]{6}$/i.test(value?.shirt)
        ? value.shirt
        : "#732f40",
    skin: choice("skin", original),
    hair: choice("hair", original === 3 ? 0 : original),
    pack: choice("pack", original),
    fit: choice("fit"),
    top: choice("top"),
    bottom: choice("bottom"),
  };
}
