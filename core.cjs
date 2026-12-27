(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HairTrackCore = api;
})(globalThis, function () {
  "use strict";
  const REGIONS = {
      hairline: "Front hairline",
      left: "Left temple",
      right: "Right temple",
      crown: "Crown / top",
      part: "Central part",
      diary: "Diary only",
    },
    CHECKS = ["angle", "lighting", "hair", "distance"];
  const rounded = (n, d = 1) => Number(n.toFixed(d)),
    hasPhoto = (e) =>
      typeof e.image === "string" &&
      e.image.startsWith("data:image/jpeg;base64,"),
    isConfirmed = (e) => CHECKS.every((k) => e.checks?.[k] === true);
  function analyzePixels(image, sourceWidth, sourceHeight) {
    const { data, width, height } = image;
    if (
      width < 2 ||
      height < 2 ||
      data.length !== width * height * 4 ||
      !(sourceWidth > 0 && sourceHeight > 0)
    )
      throw new Error("Invalid image dimensions");
    const levels = new Float64Array(width * height);
    let sum = 0,
      dark = 0,
      bright = 0,
      edgeSum = 0,
      edges = 0;
    for (let i = 0; i < levels.length; i++) {
      const k = i * 4,
        l = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
      levels[i] = l;
      sum += l;
      if (l < 20) dark++;
      if (l > 235) bright++;
    }
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let i = y * width + x;
        if (x + 1 < width) {
          edgeSum += Math.abs(levels[i] - levels[i + 1]);
          edges++;
        }
        if (y + 1 < height) {
          edgeSum += Math.abs(levels[i] - levels[i + width]);
          edges++;
        }
      }
    const mean = rounded(sum / levels.length),
      edge = rounded(edgeSum / edges),
      darkPercent = rounded((100 * dark) / levels.length),
      brightPercent = rounded((100 * bright) / levels.length),
      flags = [];
    if (mean < 45 || darkPercent > 60) flags.push("Very dark or underexposed");
    if (mean > 215 || brightPercent > 60)
      flags.push("Very bright or overexposed");
    if (edge < 3) flags.push("Low visible edge detail");
    if (Math.min(sourceWidth, sourceHeight) < 480)
      flags.push("Small source image");
    return {
      mean,
      edge,
      darkPercent,
      brightPercent,
      aspect: rounded(sourceWidth / sourceHeight, 3),
      sourceWidth,
      sourceHeight,
      flags,
    };
  }
  function compareRecords(a, b) {
    const flags = [];
    if (!a || !b || !hasPhoto(a) || !hasPhoto(b))
      return { comparable: false, flags: ["Choose two photos."] };
    if (a.id === b.id || a.date === b.date)
      flags.push("Choose photos from two separate capture dates.");
    if (a.region !== b.region) flags.push("Selected scalp views differ.");
    if (!isConfirmed(a) || !isConfirmed(b))
      flags.push("Capture setup was not fully confirmed in both entries.");
    if (!a.quality || !b.quality)
      flags.push("Image-quality information unavailable.");
    else {
      if (a.quality.flags.length || b.quality.flags.length)
        flags.push("One or both photos has a capture-quality warning.");
      if (Math.abs(a.quality.mean - b.quality.mean) > 25)
        flags.push("Average brightness differs noticeably.");
      if (Math.abs(a.quality.aspect - b.quality.aspect) > 0.15)
        flags.push("Photo shape / aspect ratio differs.");
      if (Math.abs(a.quality.edge - b.quality.edge) > 18)
        flags.push("Visible edge detail differs noticeably.");
    }
    return { comparable: flags.length === 0, flags };
  }
  function defaultPair(entries, region) {
    const candidates = entries
      .filter((e) => e.region === region && hasPhoto(e))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const latest = candidates.at(-1),
      earlier = latest
        ? [...candidates].reverse().find((e) => e.date < latest.date)
        : undefined;
    return [earlier, latest];
  }
  function makeExport(entries, includePhotos = false) {
    return {
      format: "HairTrack-local-export",
      version: 1,
      exportedAt: new Date().toISOString(),
      containsPhotos: includePhotos && entries.some(hasPhoto),
      notice:
        "Sensitive personal observations; not diagnostic. Store and share carefully.",
      records: entries.map((e) => {
        const { image, ...rest } = e;
        return includePhotos && hasPhoto(e) ? { ...rest, image } : rest;
      }),
    };
  }
  function makeSummary(entries) {
    const lines = [
      "HAIRTRACK — PERSONAL OBSERVATION SUMMARY",
      "Not diagnostic. No hair counts, density estimates or medical conclusions.",
      "Subjective diary observations and capture metadata only. Review photos separately with a clinician if appropriate.",
      "",
      `Entries: ${entries.length}`,
    ];
    for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
      lines.push(
        "",
        e.date + " • " + (REGIONS[e.region] || "Unspecified"),
        `Photo: ${hasPhoto(e) ? "Available in local diary" : "None"}`,
        `Capture checklist: ${hasPhoto(e) ? (isConfirmed(e) ? "Confirmed by user" : "Incomplete") : "Not applicable"}`,
      );
      if (e.quality)
        lines.push(
          "Technical photo flags: " +
            (e.quality.flags.join("; ") || "None from heuristic"),
        );
      if (e.shedding) lines.push("Self-reported shedding: " + e.shedding);
      if (e.wellbeing) lines.push("Self-reported wellbeing: " + e.wellbeing);
      if (e.notes) lines.push("Notes: " + e.notes);
    }
    return lines.join("\n");
  }
  return {
    REGIONS,
    CHECKS,
    analyzePixels,
    compareRecords,
    defaultPair,
    makeExport,
    makeSummary,
    hasPhoto,
    isConfirmed,
  };
});
