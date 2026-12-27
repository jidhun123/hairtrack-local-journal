(function () {
  "use strict";
  const C = window.HairTrackCore,
    $ = (id) => document.getElementById(id),
    el = (tag, text, cls) => {
      const e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    };
  let db,
    records = [],
    demo = null,
    photo = null,
    photoToken = 0,
    busy = false,
    deleteAction = null;
  const entries = () => demo || records,
    localDate = () => {
      const d = new Date();
      return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ].join("-");
    };
  const instructions = {
    hairline:
      "Face the camera with your hairline centered. Reuse the same head position and hair arrangement.",
    left: "Capture your left temple from the same side angle and distance.",
    right: "Capture your right temple from the same side angle and distance.",
    crown:
      "Ask someone to help photograph the crown or top from above. Keep the same head orientation and framing.",
    part: "Photograph the same parting from above with a similar dry hairstyle.",
  };
  function message(text, error = false) {
    $("status").textContent = text;
    $("status").classList.toggle("error", error);
  }
  function selectOptions(node, opts, selected) {
    node.replaceChildren();
    for (const [value, text] of opts) {
      const option = el("option", text);
      option.value = value;
      node.append(option);
    }
    if (selected !== undefined) node.value = selected;
  }
  function dbOpen() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("Browser storage unavailable."));
        return;
      }
      const request = indexedDB.open("HairTrackPrivateJournal-v1", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("records"))
          request.result.createObjectStore("records", { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error("Browser storage is blocked."));
    });
  }
  function transaction(mode, operation) {
    return new Promise((resolve, reject) => {
      if (!db) {
        reject(new Error("Local storage unavailable."));
        return;
      }
      const tx = db.transaction("records", mode),
        request = operation(tx.objectStore("records"));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error || request.error);
      tx.onabort = () =>
        reject(tx.error || new Error("Storage transaction aborted"));
    });
  }
  function showPanel(name) {
    for (const tab of document.querySelectorAll("nav button")) {
      if (tab.dataset.tab === name) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
    for (const n of ["capture", "compare", "journal", "privacy"])
      $(n + "-panel").hidden = n !== name;
    if (name === "compare") populateCompare(false);
    if (name === "journal") renderJournal();
  }
  function refresh() {
    $("record-count").textContent = String(entries().length);
    $("record-caption").textContent = demo
      ? "synthetic sample entries"
      : "entries in this browser";
    $("mode-label").textContent = demo
      ? "Synthetic demo"
      : "Your private records";
    $("demo-notice").hidden = !demo;
    $("demo-toggle").textContent = demo
      ? "Exit demo"
      : "Explore synthetic demo";
    $("capture-demo-lock").hidden = !demo;
    $("capture-form").hidden = !!demo;
    $("capture-form")
      .querySelectorAll("input,select,textarea,button")
      .forEach((e) => (e.disabled = !!demo));
    $("save-entry").disabled = !!demo || !db || busy;
    for (const id of [
      "download-data",
      "download-summary",
      "delete-all",
      "include-photos",
    ])
      $(id).disabled = !!demo || records.length === 0 || !db;
    $("include-photos").checked = false;
    $("export-warning").hidden = true;
    populateCompare(true);
    renderJournal();
    updateRegion(false);
  }
  function setQuality(quality) {
    const box = $("capture-quality");
    box.replaceChildren(el("strong", "On-device image check"));
    if (!quality) {
      box.classList.remove("warning");
      box.append(
        el(
          "p",
          "Choose a photo to inspect brightness, visible edge detail, clipping and image size. Photography heuristics only.",
        ),
      );
      return;
    }
    const metrics = el("div", undefined, "metrics");
    for (const [name, value] of [
      ["Brightness (0–255)", quality.mean],
      ["Visible edge detail", quality.edge],
      [
        "Very dark / bright pixels",
        quality.darkPercent + "% / " + quality.brightPercent + "%",
      ],
      ["Source image", quality.sourceWidth + " × " + quality.sourceHeight],
    ]) {
      const cell = el("div");
      cell.append(el("small", name), el("strong", String(value)));
      metrics.append(cell);
    }
    box.append(metrics);
    box.classList.toggle("warning", quality.flags.length > 0);
    if (quality.flags.length) {
      box.append(el("strong", "Capture caution"));
      const list = el("ul");
      quality.flags.forEach((x) => list.append(el("li", x)));
      box.append(list);
    } else box.append(el("strong", "No major image-quality warning"));
    box.append(
      el(
        "p",
        "Whole-image heuristics; hair, skin, background and lighting affect these values. No health inference is made.",
      ),
    );
  }
  function clearPhoto() {
    photoToken++;
    busy = false;
    photo = null;
    $("preview-image").removeAttribute("src");
    $("preview-image").hidden = true;
    $("preview-grid").hidden = true;
    $("empty-preview").hidden = false;
    $("clear-photo").hidden = true;
    $("photo-file").value = "";
    $("camera-file").value = "";
    $("photo-consent").checked = false;
    $("save-entry").disabled = !!demo || !db;
    setQuality(null);
  }
  function updateRegion(reset) {
    const region = $("region").value,
      diary = region === "diary";
    if (reset) {
      clearPhoto();
      for (const k of C.CHECKS) $("check-" + k).checked = false;
    }
    $("photo-section").hidden = diary;
    $("protocol-box").hidden = diary;
    $("view-instruction").textContent = instructions[region] || "";
    const previous = C.defaultPair(entries(), region)[1];
    $("reference-box").hidden = !previous || diary;
    if (previous && !diary) {
      $("reference-image").src = previous.image;
      $("reference-date").textContent = previous.date;
    } else $("reference-image").removeAttribute("src");
  }
  function scaledCanvas(source, w, h, max) {
    const ratio = Math.min(1, max / Math.max(w, h)),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(w * ratio));
    canvas.height = Math.max(2, Math.round(h * ratio));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function inspect(source, w, h) {
    const mini = scaledCanvas(source, w, h, 160),
      ctx = mini.getContext("2d");
    return C.analyzePixels(
      ctx.getImageData(0, 0, mini.width, mini.height),
      w,
      h,
    );
  }
  async function loadPhoto(file) {
    if (!file || demo) return;
    clearPhoto();
    const token = photoToken;
    busy = true;
    $("save-entry").disabled = true;
    message("Reading photo locally…");
    let url, source;
    try {
      if (file.size > 25 * 1024 * 1024)
        throw new Error("Choose a photo under 25 MB.");
      if (
        file.type &&
        !/^image\/(jpeg|jpg|png|webp|heic|heif|avif)$/i.test(file.type)
      )
        throw new Error("Choose a JPEG, PNG, WebP or supported camera image.");
      if ("createImageBitmap" in window) {
        try {
          source = await createImageBitmap(file);
        } catch {}
      }
      if (!source) {
        url = URL.createObjectURL(file);
        source = new Image();
        source.src = url;
        await source.decode();
      }
      const w = source.width || source.naturalWidth,
        h = source.height || source.naturalHeight;
      if (w * h > 40000000)
        throw new Error("Choose a smaller image (under 40 megapixels).");
      if (!w || !h) throw new Error("Image could not be decoded.");
      const processed = scaledCanvas(source, w, h, 1000),
        quality = inspect(source, w, h),
        image = processed.toDataURL("image/jpeg", 0.85);
      if (token !== photoToken) return;
      photo = { image, quality };
      $("preview-image").src = image;
      $("preview-image").hidden = false;
      $("preview-grid").hidden = false;
      $("empty-preview").hidden = true;
      $("clear-photo").hidden = false;
      setQuality(quality);
      message("Photo preview is in memory. It is not saved yet.");
    } catch (e) {
      if (token === photoToken) {
        clearPhoto();
        message(
          "Photo not loaded: " + (e.message || "Unsupported image format."),
          true,
        );
      }
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (source && typeof source.close === "function") source.close();
      if (token === photoToken) {
        busy = false;
        $("save-entry").disabled = !!demo || !db;
      }
    }
  }
  function photoCandidates() {
    return entries()
      .filter((e) => e.region === $("compare-region").value && C.hasPhoto(e))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  }
  function populateCompare(reset) {
    let region = $("compare-region").value || "crown",
      before = $("compare-before").value,
      after = $("compare-after").value;
    const available = Object.entries(C.REGIONS).filter(([k]) => k !== "diary");
    if (!available.some(([k]) => k === region)) region = "crown";
    if (reset && !entries().some((e) => e.region === region && C.hasPhoto(e))) {
      region = entries().find((e) => C.hasPhoto(e))?.region || region;
    }
    selectOptions($("compare-region"), available, region);
    const candidates = photoCandidates(),
      [defaultBefore, defaultAfter] = C.defaultPair(candidates, region),
      opts = [["", "Choose date"], ...candidates.map((e) => [e.id, e.date])];
    selectOptions(
      $("compare-before"),
      opts,
      !reset && candidates.some((e) => e.id === before)
        ? before
        : defaultBefore?.id || "",
    );
    selectOptions(
      $("compare-after"),
      opts,
      !reset && candidates.some((e) => e.id === after)
        ? after
        : defaultAfter?.id || "",
    );
    renderCompare();
  }
  function renderCompare() {
    const candidates = photoCandidates(),
      before = candidates.find((e) => e.id === $("compare-before").value),
      after = candidates.find((e) => e.id === $("compare-after").value);
    for (const [slot, entry] of [
      ["before", before],
      ["after", after],
    ]) {
      const img = $("photo-" + slot);
      img.hidden = !entry;
      $(slot + "-empty").hidden = !!entry;
      $("caption-" + slot).textContent = entry
        ? entry.date +
          " · " +
          C.REGIONS[entry.region] +
          (entry.demo ? " · synthetic" : "")
        : slot === "before"
          ? "Earlier"
          : "Later";
      if (entry) img.src = entry.image;
      else img.removeAttribute("src");
    }
    const box = $("comparison-result"),
      result = C.compareRecords(before, after);
    box.replaceChildren();
    box.classList.toggle("warning", !!before && !!after && !result.comparable);
    if (!before || !after) {
      box.append(
        el("strong", "Save two photos of the same view on different dates."),
      );
      return;
    }
    box.append(
      el(
        "strong",
        result.comparable
          ? "No major capture mismatch detected"
          : "Compare cautiously",
      ),
    );
    if (result.flags.length) {
      const list = el("ul");
      result.flags.forEach((x) => list.append(el("li", x)));
      box.append(list);
    }
    box.append(
      el(
        "p",
        `Brightness: ${before.quality?.mean ?? "—"} → ${after.quality?.mean ?? "—"} · edge detail: ${before.quality?.edge ?? "—"} → ${after.quality?.edge ?? "—"}.`,
      ),
    );
    box.append(
      el(
        "p",
        "Technical photo consistency only. Matching values do not establish matching angle, medical change or hair health. Inspect the images visually.",
      ),
    );
  }
  function renderJournal() {
    const list = $("journal-list");
    list.replaceChildren();
    const sorted = [...entries()].sort(
      (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
    );
    if (!sorted.length) {
      list.append(
        el(
          "div",
          "No saved entries yet. Start a check-in, or explore the temporary synthetic demo.",
          "card",
        ),
      );
      return;
    }
    for (const entry of sorted) {
      const card = el("article", undefined, "card entry");
      if (C.hasPhoto(entry)) {
        const img = el("img");
        img.src = entry.image;
        img.alt =
          (entry.demo ? "Synthetic pattern" : "Saved photo") +
          " · " +
          C.REGIONS[entry.region];
        card.append(img);
      } else card.append(el("div", "≡", "diary-icon"));
      const copy = el("div");
      copy.append(el("h3", entry.date + " · " + C.REGIONS[entry.region]));
      if (entry.demo)
        copy.append(el("p", "SYNTHETIC SAMPLE — not patient data"));
      if (entry.shedding) copy.append(el("p", "Shedding: " + entry.shedding));
      if (entry.wellbeing)
        copy.append(el("p", "Wellbeing: " + entry.wellbeing));
      if (entry.notes) copy.append(el("p", entry.notes));
      if (entry.quality)
        copy.append(
          el(
            "p",
            "Capture flags: " +
              (entry.quality.flags.join("; ") || "None from heuristic"),
          ),
        );
      card.append(copy);
      if (!demo) {
        const del = el("button", "Delete entry", "text");
        del.addEventListener("click", () => askDelete(entry.id));
        card.append(del);
      }
      list.append(card);
    }
  }
  function askDelete(id) {
    if (demo || !db) return;
    deleteAction = id;
    const all = id === "all";
    $("delete-title").textContent = all
      ? "Delete all local records?"
      : "Delete this entry?";
    $("delete-message").textContent = all
      ? "This will remove all HairTrack records from this browser store. Exports and backups are not affected."
      : "This entry and its local photo will be removed. Exports and backups are not affected.";
    $("confirm-delete").textContent = all
      ? "Delete everything"
      : "Delete this entry";
    $("delete-dialog").showModal();
  }
  function download(text, type, name) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = el("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    message("Download requested. Review the unencrypted file before sharing.");
  }
  function syntheticImage(delta) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 720;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#c6b09a";
    ctx.fillRect(0, 0, 720, 720);
    ctx.strokeStyle = `rgb(${50 + delta},54,47)`;
    ctx.lineWidth = 7;
    for (let x = -200; x < 900; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + 150, 240, x - 120, 460, x + 70, 720);
      ctx.stroke();
    }
    ctx.fillStyle = "#f6f2e8";
    ctx.fillRect(15, 15, 300, 46);
    ctx.fillStyle = "#234136";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText("SYNTHETIC PATTERN CARD", 23, 46);
    return {
      image: canvas.toDataURL("image/jpeg", 0.86),
      quality: inspect(canvas, 720, 720),
    };
  }
  function demoRecords() {
    const check = Object.fromEntries(C.CHECKS.map((k) => [k, true]));
    return [
      {
        id: "demo-a",
        date: "2026-01-01",
        region: "crown",
        demo: true,
        checks: check,
        notes: "Illustrative pattern card A. Not patient data.",
        ...syntheticImage(0),
      },
      {
        id: "demo-b",
        date: "2026-01-08",
        region: "crown",
        demo: true,
        checks: check,
        notes: "Illustrative pattern card B. Not patient data.",
        ...syntheticImage(4),
      },
      {
        id: "demo-c",
        date: "2026-01-08",
        region: "diary",
        demo: true,
        shedding: "Unsure",
        wellbeing: "Okay",
        notes: "Example diary wording only.",
      },
    ];
  }
  function setUp() {
    selectOptions($("region"), Object.entries(C.REGIONS), "crown");
    $("entry-date").value = localDate();
    $("entry-date").max = localDate();
    updateRegion(false);
    for (const tab of document.querySelectorAll("nav button"))
      tab.addEventListener("click", () => showPanel(tab.dataset.tab));
    $("start-capture").addEventListener("click", () => {
      showPanel("capture");
      $("capture-panel").scrollIntoView({ block: "start" });
      $("region").focus();
    });
    $("demo-toggle").addEventListener("click", () => {
      if (!demo && photo) {
        message(
          "Remove or save your photo preview before entering demo mode.",
          true,
        );
        return;
      }
      demo = demo ? null : demoRecords();
      refresh();
      showPanel(demo ? "compare" : "capture");
      message(
        demo
          ? "Synthetic demo: nothing is stored or exported."
          : "Back to your own local records.",
      );
    });
    $("region").addEventListener("change", () => updateRegion(true));
    $("clear-photo").addEventListener("click", () => {
      clearPhoto();
      message("Photo preview removed.");
    });
    for (const id of ["photo-file", "camera-file"])
      $(id).addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (file) loadPhoto(file);
      });
    $("capture-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (demo || !db || busy) return;
      const date = $("entry-date").value,
        region = $("region").value,
        notes = $("notes").value.trim(),
        shedding = $("shedding").value,
        wellbeing = $("wellbeing").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > localDate()) {
        message("Choose a valid capture date up to today.", true);
        return;
      }
      if (region !== "diary" && !photo) {
        message("Choose a photo or select Diary only.", true);
        return;
      }
      if (region !== "diary" && !$("photo-consent").checked) {
        message("Confirm local photo storage before saving.", true);
        return;
      }
      if (region === "diary" && !notes && !shedding && !wellbeing) {
        message(
          "Add at least one optional diary observation before saving.",
          true,
        );
        return;
      }
      const entry = {
        id:
          globalThis.crypto?.randomUUID?.() ||
          String(Date.now()) + "-" + Math.random().toString(36).slice(2),
        date,
        region,
        notes,
        shedding,
        wellbeing,
        checks: Object.fromEntries(
          C.CHECKS.map((k) => [k, $("check-" + k).checked]),
        ),
      };
      if (region !== "diary") Object.assign(entry, photo);
      busy = true;
      $("save-entry").disabled = true;
      try {
        await transaction("readwrite", (store) => store.add(entry));
        records = await transaction("readonly", (store) => store.getAll());
        clearPhoto();
        $("capture-form").reset();
        $("region").value = region;
        $("entry-date").value = localDate();
        for (const k of C.CHECKS) $("check-" + k).checked = false;
        refresh();
        message("Saved locally. No data was uploaded.");
      } catch (e) {
        message(
          "Not saved: " +
            (e.message || "Local storage may be full or unavailable."),
          true,
        );
      } finally {
        busy = false;
        $("save-entry").disabled = !!demo || !db;
      }
    });
    $("compare-region").addEventListener("change", () => {
      const selected = $("compare-region").value;
      selectOptions($("compare-before"), []);
      selectOptions($("compare-after"), []);
      populateCompare(false);
      $("compare-region").value = selected;
    });
    for (const id of ["compare-before", "compare-after"])
      $(id).addEventListener("change", renderCompare);
    $("include-photos").addEventListener("change", () => {
      $("export-warning").hidden = !$("include-photos").checked;
    });
    $("download-data").addEventListener("click", () => {
      if (!demo && records.length)
        download(
          JSON.stringify(
            C.makeExport(records, $("include-photos").checked),
            null,
            2,
          ),
          "application/json",
          "hairtrack-data-" + localDate() + ".json",
        );
    });
    $("download-summary").addEventListener("click", () => {
      if (!demo && records.length)
        download(
          C.makeSummary(records),
          "text/plain",
          "hairtrack-summary-" + localDate() + ".txt",
        );
    });
    $("delete-all").addEventListener("click", () => askDelete("all"));
    $("cancel-delete").addEventListener("click", () => {
      $("delete-dialog").close();
      deleteAction = null;
    });
    $("confirm-delete").addEventListener("click", async () => {
      if (demo || !deleteAction) return;
      const action = deleteAction;
      deleteAction = null;
      $("delete-dialog").close();
      try {
        await transaction("readwrite", (store) =>
          action === "all" ? store.clear() : store.delete(action),
        );
        records = await transaction("readonly", (store) => store.getAll());
        if (action === "all") clearPhoto();
        refresh();
        message(
          action === "all"
            ? "All local records deleted."
            : "Local entry deleted.",
        );
      } catch (e) {
        message(
          "Deletion failed: " + (e.message || "Storage unavailable."),
          true,
        );
      }
    });
    $("save-entry").disabled = true;
    dbOpen()
      .then(async (result) => {
        db = result;
        db.onversionchange = () => {
          db.close();
          db = null;
          $("storage-status").textContent =
            "Storage changed; reopen this page.";
          refresh();
        };
        records = await transaction("readonly", (store) => store.getAll());
        $("storage-status").textContent = "Local vault ready";
        refresh();
      })
      .catch((e) => {
        if (db) {
          db.close();
          db = null;
        }
        $("storage-status").textContent = "Local vault unavailable";
        message(
          "This browser could not open the local vault. Try the same HTML in a regular browser profile or localhost. No records are saved.",
          true,
        );
        refresh();
      });
  }
  setUp();
})();
