// FRIES MEMO — p5.js 2
// 在 VS Code 中用 Live Server 打开 index.html。
// index.html 负责页面和样式；这个文件负责全部绘图与交互。
// 使用 1600 × 900 设计坐标，网页会等比例缩放画面。

// 1. 全局变量：当前场景、素材、Memo 和交互状态
// FRIES MEMO — p5.js 2.0.5. Open with VS Code Live Server.
// Logical coordinates remain 1600 × 900 at every browser size.
const SCENE_W = 1600,
  SCENE_H = 900;
const FORK = { gripToTip: 280, tipInset: 20, stackGap: 36, stackTop: 260 };
const MAX_PICKED = 1 + Math.floor((FORK.stackTop - FORK.tipInset) / FORK.stackGap);
let pieces = [],
  picked = [],
  active = false,
  hold = null,
  nextId = 0;
// Pointer coordinates use scene pixels for mouse, finger and Apple Pencil alike.
let inputX = 0, inputY = 0, inputType = "mouse", activePointerId = null;
const APP_VERSION = "2026-10-26-touch";
let forkPosition = { x: 1270, y: 780 };
let bgImage,
  plateImage,
  forkImage,
  ready = false;
const statusNode = document.querySelector("#status");

// Scene orchestration. Memo originals and archived receipts live in localStorage.
const STORAGE_KEY = "fries-memo-v1";
const MEMO_CHAR_LIMIT = 40;
let shelfPage = 0,
  shelfScroll = 0,
  shelfTarget = 0,
  shelfGesture = null;
const PLATE = { x: 890, y: 555, rx: 410, ry: 265 };
const CARTON_HOME = { x: 250, y: 790 };
let pourState = "ready",
  pourCarton = { ...CARTON_HOME },
  pourDragOffset = null,
  pourReturnFrom = null;
let pourDropOrigin = null;
let scene = "kitchen",
  assets = {},
  boxes = [],
  work = [],
  receipts = [],
  selectedBox = null,
  orderNo = 1;
let dragMemo = null,
  dragOffset = null,
  boardPage = 0,
  digestState = "ready",
  digestStart = 0,
  currentReceipt = null,
  savedCurrent = false;
let pourStarted = -10000,
  saveSnapStarted = -10000;
let mouthFork = { x: 900, y: 620 },
  mouthDragging = false,
  mouthDragOffset = { x: 0, y: 0 };
const ui = (id) => document.getElementById(id);
const assetFiles = {
  kitchen: "backgrounds/bg_scene1_kitchen.svg",
  digest: "backgrounds/bg_scene3_digest.svg",
  board: "backgrounds/bg_board_empty.svg",
  cartonBack: "objects/carton_back.svg",
  cartonFront: "objects/carton_front.svg",
  cartonFries: "objects/carton_fries.svg",
  cartonShadow: "objects/carton_shadow.svg",
  newCarton: "objects/carton_new_placeholder.svg",
  beam: "objects/lamp_beam.svg",
  ticket: "objects/ticket_blank.svg",
  mouthOpen: "objects/mouth_open.svg",
  mouthClosed: "objects/mouth_closed.svg",
  paper: "objects/receipt_print_blank.svg",
  boardPaper: "objects/receipt_board_blank.svg",
  logo: "objects/receipt_logo.svg",
  red: "objects/magnet_red.svg",
  yellow: "objects/magnet_yellow.svg",
  green: "objects/magnet_green.svg",
  blue: "objects/magnet_blue.svg",
  smoke: "objects/smoke_puff.svg",
  rail: "layers/s1_ticket_rail_clip.svg",
  ledge: "layers/s1_station_back_ledge.svg",
  lip: "layers/s1_station_front_lip.svg",
  trash: "layers/s1_trash_bin.svg",
  printer: "layers/s3_printer.svg",
  grain: "layers/grain_overlay.svg",
  dots1: "nav/step_dots_1.svg",
  dots2: "nav/step_dots_2.svg",
  dots3: "nav/step_dots_3.svg",
};
for (let count = 1; count <= 8; count++)
  assetFiles["countFries" + count] =
    "objects/carton_fries_counts/carton_fries_" + count + ".svg";
const POUR_TIMING = { turn: 500, fall: 1600, return: 650 };

// 2. setup：网页打开时，创建画布并加载素材

async function setup() {
  const canvas = createCanvas(SCENE_W, SCENE_H);
  canvas.parent("stage");
  canvas.elt.setAttribute("aria-label", "Pick Your Fries interactive canvas");
  pixelDensity(1);
  textFont("monospace");
  canvas.elt.addEventListener("contextmenu", (event) => event.preventDefault());
  bindCanvasPointers(canvas.elt);
  console.info("FRIES MEMO", APP_VERSION);
  setStatus("Loading kitchen assets…");
  try {
    [bgImage, plateImage, forkImage] = await Promise.all([
      loadSvg("assets/backgrounds/bg_scene2_pick.svg"),
      loadSvg("assets/objects/plate.svg"),
      loadSvg("fork_long.svg"),
    ]);
    await loadFlowAssets();
    ready = true;
    initFlow();
  } catch (error) {
    setStatus("Asset loading failed: " + error.message);
    console.error(error);
  }
}
// Rasterize SVG first: this p5 2 build decodes raster images reliably.

// 3. draw：每一帧绘制当前场景

function draw() {
  background("#FFFDF8");
  if (!ready) return;
  if (scene === "kitchen") drawKitchen();
  else if (scene === "pick") {
    drawPouringPick();
    drawSteps(2);
  } else if (scene === "digest") drawDigest();
  else drawBoard();
  // Static grain stays below the interactive HTML controls.
  push();
  tint(255, 65);
  image(assets.grain, 0, 0, 1600, 900);
  pop();
}

// 4. 统一指针事件：鼠标、手指和 Apple Pencil 共用同一套交互。
// 不再依赖触屏浏览器把触摸模拟成鼠标事件。
function forkTipOffset() {
  // Touch has no hover: let a finger or Pencil directly press the desired word.
  return inputType === "mouse" ? FORK.gripToTip : 0;
}
function bindCanvasPointers(element) {
  function update(event) {
    const bounds = element.getBoundingClientRect();
    inputX = (event.clientX - bounds.left) * SCENE_W / bounds.width;
    inputY = (event.clientY - bounds.top) * SCENE_H / bounds.height;
    inputType = event.pointerType || "mouse";
  }
  element.addEventListener("pointerdown", event => {
    if (!ready || activePointerId !== null || event.isPrimary === false || event.button > 0) return;
    event.preventDefault();
    update(event);
    activePointerId = event.pointerId;
    element.setPointerCapture(event.pointerId);
    handleScenePress(event);
  }, {passive: false});
  element.addEventListener("pointermove", event => {
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    if (activePointerId === null && event.pointerType !== "mouse") return;
    update(event);
    if (activePointerId !== null) {
      event.preventDefault();
      handleSceneDrag();
    } else handleSceneMove();
  }, {passive: false});
  element.addEventListener("pointerup", event => {
    if (event.pointerId !== activePointerId) return;
    event.preventDefault();
    update(event);
    // Clear first, so the normal capture release does not cancel a completed drop.
    activePointerId = null;
    handleSceneRelease();
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
  }, {passive: false});
  element.addEventListener("pointercancel", event => {
    if (event.pointerId === activePointerId) cancelCanvasGesture();
  });
  element.addEventListener("lostpointercapture", event => {
    if (event.pointerId === activePointerId) cancelCanvasGesture();
  });
  element.addEventListener("wheel", event => {
    update(event);
    if (handleSceneWheel(event) === false) event.preventDefault();
  }, {passive: false});
  window.addEventListener("blur", cancelCanvasGesture);
}
function cancelCanvasGesture() {
  activePointerId = null;
  hold = null;
  if (dragMemo && dragOffset) {
    dragMemo.x = dragOffset.startX;
    dragMemo.y = dragOffset.startY;
  }
  dragMemo = null;
  shelfGesture = null;
  if (pourState === "dragging") returnCarton();
  if (mouthDragging) mouthFork = {x: 900, y: 620};
  mouthDragging = false;
}

// 4. 鼠标事件：点击、移动、拖动、松开和滚轮

function handleScenePress(event) {
  if (!ready || !inScene() || ui("new-box").open || ui("receipt-detail").open) return;
  // HTML overlays own navigation and inputs; only canvas presses enter this handler.
  if (event?.target?.tagName !== "CANVAS") return;
  if (scene === "pick") {
    if (
      pourState === "ready" &&
      Math.abs(inputX - pourCarton.x) < 150 &&
      inputY > pourCarton.y - 490 &&
      inputY < pourCarton.y + 25
    ) {
      pourState = "dragging";
      pourDragOffset = { x: pourCarton.x - inputX, y: pourCarton.y - inputY };
      return false;
    }
    if (pourState === "poured") return pickMousePressed();
    return false;
  }
  if (scene === "kitchen") {
    for (const p of [...work].reverse()) {
      if (Math.abs(inputX - p.x) < p.length / 2 + 15 && Math.abs(inputY - p.y) < 38) {
        dragMemo = p;
        dragOffset = { x: p.x - inputX, y: p.y - inputY, startX: p.x, startY: p.y };
        return false;
      }
    }
    if (inputX > 890 && inputX < 1530 && inputY > 225 && inputY < 855) {
      shelfGesture = { x: inputX, scroll: shelfScroll, moved: false };
      return false;
    }
  }
  if (scene === "digest" && digestState === "ready" && loadedForkHit(inputX, inputY)) {
    mouthDragging = true;
    mouthDragOffset = { x: mouthFork.x - inputX, y: mouthFork.y - inputY };
    return false;
  }
  if (scene === "board") {
    const index = boardHit(inputX, inputY);
    if (index !== null) openReceipt(receipts[index]);
  }
}

function handleSceneMove() {
  if (scene === "pick" && pourState === "poured") pickMouseMoved();
}

function handleSceneDrag() {
  if (scene === "pick") {
    if (pourState === "dragging") {
      pourCarton = { x: inputX + pourDragOffset.x, y: inputY + pourDragOffset.y };
      return false;
    }
    if (pourState === "poured") return pickMouseDragged();
    return false;
  }
  if (scene === "kitchen" && dragMemo) {
    dragMemo.x = Math.max(
      dragMemo.length / 2,
      Math.min(1600 - dragMemo.length / 2, inputX + dragOffset.x),
    );
    dragMemo.y = Math.max(420, Math.min(850, inputY + dragOffset.y));
  } else if (scene === "kitchen" && shelfGesture) {
    const dx = inputX - shelfGesture.x;
    if (Math.abs(dx) > 12) shelfGesture.moved = true;
    if (shelfGesture.moved)
      shelfScroll = Math.max(
        0,
        Math.min(Math.floor(boxes.length / 6) * 600, shelfGesture.scroll - dx),
      );
  }
  if (scene === "digest" && mouthDragging)
    mouthFork = { x: inputX + mouthDragOffset.x, y: inputY + mouthDragOffset.y };
  return false;
}

function handleSceneRelease() {
  if (scene === "pick") {
    if (pourState === "dragging") {
      if (inScene() && inPlate(inputX, inputY)) startPour();
      else returnCarton();
      return false;
    }
    if (pourState === "poured") {
      const result = pickMouseReleased();
      syncUI();
      return result;
    }
    return;
  }
  if (scene === "kitchen" && shelfGesture) {
    const gesture = shelfGesture;
    shelfGesture = null;
    if (gesture.moved) {
      setShelf(Math.round(shelfScroll / 600));
      setStatus("Drag the rack sideways to browse more boxes.");
      return;
    }
    for (let i = 0; i <= boxes.length; i++) {
      const s = boxSlot(i);
      if (Math.abs(inputX - s.x) < 93 && inputY > s.y - 300 && inputY < s.y + 20) {
        if (i === boxes.length) {
          ui("box-name").value = "";
          ui("new-box").showModal();
          ui("box-name").focus();
        } else {
          selectedBox = boxes[i].id;
          setStatus(
            boxes[i].memos.length
              ? `${boxes[i].name} selected. Follow the next sign.`
              : "This box is empty. Drag a memo into it first.",
          );
          syncUI();
        }
        break;
      }
    }
    return;
  }
  if (scene === "kitchen" && dragMemo) {
    const p = dragMemo;
    let accepted = false;
    if (inputX < 165 && inputY > 260) {
      work = work.filter((m) => m !== p);
      accepted = true;
      setStatus("Memo discarded.");
    } else
      for (let i = 0; i < boxes.length; i++) {
        const s = boxSlot(i);
        if (Math.abs(inputX - s.x) < 100 && inputY > s.y - 310 && inputY < s.y + 25) {
          if (boxes[i].memos.length >= 8)
            setStatus("This box is full. Choose another box.");
          else {
            boxes[i].memos.push({ id: p.originalId, text: p.words.join(" ") });
            work = work.filter((m) => m !== p);
            accepted = true;
            setStatus(`Archived in ${boxes[i].name}.`);
          }
          break;
        }
      }
    if (!accepted) {
      p.x = dragOffset.startX;
      p.y = dragOffset.startY;
    }
    dragMemo = null;
    persist();
    syncUI();
  }
  if (scene === "digest" && mouthDragging) {
    mouthDragging = false;
    if (mouthFork.x < 650 && mouthFork.y > 420 && mouthFork.y < 850) startDigest();
    else mouthFork = { x: 900, y: 620 };
  }
}

function handleSceneWheel(event) {
  if (scene === "kitchen" && inputX > 890 && inputY > 225 && inputY < 855) {
    setShelf(shelfPage + Math.sign(event.deltaX || event.deltaY));
    return false;
  }
}

// 5. 场景一：输入 Memo、薯条盒和货架

function drawKitchen() {
  image(assets.kitchen, 0, 0, 1600, 900);
  drawSteps(1);
  if (!shelfGesture) shelfScroll += (shelfTarget - shelfScroll) * 0.18;
  push();
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.rect(890, 225, 640, 630);
  drawingContext.clip();
  // Lower row has its own lamps; each selected box uses the lamp above its row.
  for (let col = 0; col < 3; col++) {
    const x = 1010 + col * 200;
    noStroke();
    fill("#5a2e28");
    ellipse(x, 558, 78, 17);
    fill("#FAD68A");
    ellipse(x, 558, 69, 11);
  }
  if (selectedBox) {
    const i = boxes.findIndex((b) => b.id === selectedBox),
      s = boxSlot(i),
      lower = Math.floor((i % 6) / 3);
    image(assets.beam, s.x - 84, lower ? 548 : 200, 168, lower ? 260 : 340);
  }
  boxes.forEach((b, i) => {
    if (i % 6 < 3) drawBox(b, i);
  });
  image(assets.ledge, 0, 0, 1600, 900);
  for (let col = 0; col < 3; col++) {
    const x = 1010 + col * 200;
    stroke("#5a2e28");
    strokeWeight(3);
    fill("#FAD68A");
    ellipse(x, 562, 74, 17);
  }
  boxes.forEach((b, i) => {
    if (i % 6 >= 3) drawBox(b, i);
  });
  {
    const slot = boxSlot(boxes.length);
    image(assets.newCarton, slot.x - 93, slot.y - 303.8, 186, 322.4);
    noStroke();
    fill("#5a2e28");
    textAlign(CENTER, CENTER);
    textSize(22);
    text("+ NEW BOX", slot.x, slot.y - 95);
  }
  drawingContext.restore();
  pop();
  image(assets.lip, 0, 0, 1600, 900);
  image(assets.trash, 0, 0, 1600, 900);
  image(assets.ticket, 290, 150, 386, 252);
  image(assets.rail, 0, 0, 1600, 900);
  for (const piece of work) {
    push();
    let progress =
      piece.born === undefined ? 1 : Math.min(1, (millis() - piece.born) / 1000);
    let y = piece.y;
    if (progress < 1) y = 250 + (piece.y - 250) * progress * progress;
    else if (piece.born !== undefined && millis() - piece.born < 1300)
      y -= Math.sin(((millis() - piece.born - 1000) / 300) * Math.PI) * 12;
    translate(piece.x, y);
    rotate((piece.angle * Math.PI) / 180);
    if (progress < 0.5) tint(255, 180 + progress * 150);
    drawFry(piece, null, Math.min(1, progress * 1.5));
    pop();
    if (
      piece.born !== undefined &&
      millis() - piece.born > 1000 &&
      millis() - piece.born < 1400
    ) {
      const age = (millis() - piece.born - 1000) / 400;
      push();
      tint(255, 255 * (1 - age));
      image(
        assets.smoke,
        piece.x - piece.length / 2 - 20,
        piece.y - 35 - age * 25,
        40,
        40,
      );
      image(
        assets.smoke,
        piece.x + piece.length / 2 - 20,
        piece.y - 35 - age * 25,
        40,
        40,
      );
      pop();
    }
  }
}
// Oriented rectangles keep random placement from covering neighboring text.

function fryOrder(event) {
  event.preventDefault();
  const value = ui("memo-input").value.trim().replace(/\s+/g, " ");
  if (!value) return;
  if (value.length > MEMO_CHAR_LIMIT) {
    setStatus("Keep each memo to 40 characters, including spaces and punctuation.");
    return;
  }
  if (!/^[\x20-\x7E]+$/.test(value)) {
    setStatus("Please use English letters, numbers and punctuation for this version.");
    return;
  }
  if (work.length >= 6) {
    setStatus("Make room on the counter: archive a fry or drop it in the bin first.");
    return;
  }
  const p = workPiece({ id: orderNo, text: value }, work.length);
  p.born = millis();
  work.push(p);
  orderNo++;
  ui("memo-input").value = "";
  ui("char-count").textContent = "0 / " + MEMO_CHAR_LIMIT;
  persist();
  syncUI();
  setStatus("Fresh fries! Drag your memo into a box.");
}

function drawBox(b, i) {
  const slot = boxSlot(i),
    lift = selectedBox === b.id ? -12 : 0;
  drawCarton(slot.x, slot.y + lift, 0.62, b.memos.length, b.name);
}

function drawCarton(x, y, size, count, name = "", showCount = true) {
  push();
  translate(x, y);
  scale(size);
  image(assets.cartonShadow, -150, -490, 300, 520);
  image(assets.cartonBack, -150, -490, 300, 520);
  const visibleCount = Math.max(0, Math.min(8, Math.floor(count)));
  if (visibleCount) image(assets["countFries" + visibleCount], -150, -490, 300, 520);
  image(assets.cartonFront, -150, -490, 300, 520);
  noStroke();
  fill("#5A2E28");
  textAlign(CENTER, CENTER);
  textSize(19);
  text(name, 0, -116);
  if (showCount) {
    textSize(17);
    text(`${count} / 8`, 0, -90);
  }
  pop();
}

function boxSlot(i) {
  const local = i % 6;
  return {
    x: 1010 + (local % 3) * 200 + Math.floor(i / 6) * 600 - shelfScroll,
    y: Math.floor(local / 3) * 268 + 532,
  };
}

function setShelf(page) {
  shelfPage = Math.max(0, Math.min(Math.floor(boxes.length / 6), page));
  shelfTarget = shelfPage * 600;
  syncUI();
}

function workPiece(memo, index) {
  const p = makePiece(
    memo.text.split(/\s+/),
    410 + (index % 2) * 130,
    490 + Math.floor(index / 2) * 105,
    index % 2 ? 5 : -5,
    "MEMO " + String(memo.id).padStart(2, "0"),
  );
  p.originalId = memo.id;
  return p;
}

// 6. 场景二：拖盒倾倒和叉取薯条

function drawPouringPick() {
  const age = millis() - pourStarted,
    box = boxes.find((b) => b.id === selectedBox);
  if (pourState === "pouring") {
    const progress = Math.max(
      0,
      Math.min(1, (age - POUR_TIMING.turn) / POUR_TIMING.fall),
    );
    const original = pieces.map((p) => ({ x: p.x, y: p.y, angle: p.angle }));
    pieces.forEach((p, i) => {
      const q = Math.max(0, Math.min(1, progress * 1.4 - i * 0.055));
      p.x = 850 + (p.x - 850) * q;
      p.y = 235 + (p.y - 235) * q * q;
      p.angle += (1 - q) * 65;
    });
    // Keep hidden fries inside the inverted carton until the drop begins.
    const all = pieces;
    if (age < POUR_TIMING.turn) pieces = [];
    drawPick();
    pieces = all;
    pieces.forEach((p, i) => Object.assign(p, original[i]));
    if (age < POUR_TIMING.turn + POUR_TIMING.fall) {
      const q = ease(age / POUR_TIMING.turn);
      push();
      translate(
        pourDropOrigin.x + (850 - pourDropOrigin.x) * q,
        pourDropOrigin.y + (-65 - pourDropOrigin.y) * q,
      );
      rotate(Math.PI * q);
      drawCarton(
        0,
        0,
        1,
        age < POUR_TIMING.turn
          ? box.memos.length
          : Math.max(0, box.memos.length - Math.floor(progress * box.memos.length)),
        box.name,
      );
      pop();
    } else {
      const q = ease((age - POUR_TIMING.turn - POUR_TIMING.fall) / POUR_TIMING.return);
      push();
      translate(850 + (CARTON_HOME.x - 850) * q, -65 + (CARTON_HOME.y + 65) * q);
      rotate(Math.PI * (1 - q));
      drawCarton(0, 0, 1, 0, box.name);
      pop();
      if (age >= POUR_TIMING.turn + POUR_TIMING.fall + POUR_TIMING.return) {
        pourState = "poured";
        pourCarton = { ...CARTON_HOME };
        setStatus("Click the fork. Hold a word to select, then release.");
      }
    }
  } else {
    const all = pieces;
    if (pourState !== "poured") pieces = [];
    drawPick();
    pieces = all;
    if (pourState === "returning") {
      const q = ease(age / 450);
      pourCarton = {
        x: pourReturnFrom.x + (CARTON_HOME.x - pourReturnFrom.x) * q,
        y: pourReturnFrom.y + (CARTON_HOME.y - pourReturnFrom.y) * q,
      };
      if (age >= 450) {
        pourState = "ready";
        pourCarton = { ...CARTON_HOME };
      }
    }
    drawCarton(
      pourCarton.x,
      pourCarton.y,
      1,
      pourState === "poured" ? 0 : box.memos.length,
      box.name,
    );
  }
  if (pourState === "ready" || pourState === "dragging") {
    noStroke();
    fill("#5a2e28");
    textAlign(CENTER, TOP);
    textSize(22);
    text("Drag the box onto the plate", 890, 230);
  }
}

function drawPick() {
  background("#fffdf8");
  if (!ready) return;
  image(bgImage, 0, 0, 1600, 900);
  image(plateImage, 465, 275, 850, 548);
  noStroke();
  fill("#5a2e28");
  textAlign(LEFT, BASELINE);
  textSize(29);
  text("PICK YOUR FRIES", 470, 55);
  textSize(19);
  text(
    pourState === "poured"
      ? "Hold to select words. Release to pick."
      : "Drag the box over the plate, then release.",
    470,
    88,
  );
  if (hold) {
    const piece = pieces.find((p) => p.id === hold.id);
    hold.hi = Math.min(
      piece.words.length - 1,
      hold.index + Math.floor((millis() - hold.started) / 450),
    );
  }
  for (const piece of pieces) {
    push();
    translate(piece.x, piece.y);
    rotate((piece.angle * Math.PI) / 180);
    drawFry(piece, hold?.id === piece.id ? hold : null);
    pop();
  }
  push();
  translate(forkPosition.x, forkPosition.y);
  push();
  rotate(Math.PI);
  image(forkImage, -24, -6, 48, 684);
  pop();
  picked.forEach((piece, i) => {
    push();
    translate(piece.gripOffset, -FORK.tipInset - i * FORK.stackGap);
    drawFry(piece);
    pop();
  });
  pop();
}

function pourSelectedBox() {
  const box = boxes.find((b) => b.id === selectedBox);
  if (!box) return;
  pourState = "ready";
  pourCarton = { ...CARTON_HOME };
  pourDragOffset = null;
  pourStarted = -10000;
  hold = null;
  picked = [];
  active = false;
  forkPosition = { x: 1490, y: 810 };
  pieces = box.memos.map((memo) => {
    const p = makePiece(
      memo.text.split(/\s+/),
      0,
      0,
      0,
      "MEMO " + String(memo.id).padStart(2, "0"),
    );
    p.originalId = memo.id;
    return p;
  });
  scatterOnPlate(pieces);
  updateSelection();
  syncUI();
  setStatus("Drag the fries box over the plate, then release to pour.");
}

function startPour() {
  pourDropOrigin = { ...pourCarton };
  pourState = "pouring";
  pourStarted = millis();
  setStatus("Pouring… the empty box will return to its place.");
}

function returnCarton() {
  pourReturnFrom = { ...pourCarton };
  pourState = "returning";
  pourStarted = millis();
  setStatus("Drop the box inside the plate to pour.");
}

function scatterOnPlate(items) {
  let bestLayout = null,
    bestScore = Infinity;
  const ordered = [...items].sort((a, b) => b.length - a.length);
  for (let attempt = 0; attempt < 18; attempt++) {
    const placed = [];
    let score = 0;
    for (const item of ordered) {
      let chosen = null,
        chosenScore = Infinity;
      for (let sample = 0; sample < 500; sample++) {
        const tilt = (Math.random() * 2 - 1) * (items.length > 5 ? 17 : 32);
        const candidate = {
          ...item,
          x: 560 + Math.random() * 650,
          y: 340 + Math.random() * 430,
          angle: tilt,
        };
        if (!fitsPlate(candidate)) continue;
        const penalty = placed.reduce(
          (sum, p) => sum + overlapDepth(candidate, p) ** 2,
          0,
        );
        if (penalty < chosenScore) {
          chosen = candidate;
          chosenScore = penalty;
          if (penalty === 0) break;
        }
      }
      if (!chosen) {
        chosen = {
          ...item,
          x: 890,
          y: 370 + placed.length * 53,
          angle: (Math.random() - 0.5) * 8,
        };
        chosenScore = 1e6;
      }
      placed.push(chosen);
      score += chosenScore;
    }
    if (score < bestScore) {
      bestScore = score;
      bestLayout = placed;
    }
    if (score === 0) break;
  }
  // At eight maximum-length fries, random diagonal packing can hide text.
  // Try subtly jittered rows as a readable fallback; memo order is still shuffled.
  if (bestScore > 0) {
    for (let attempt = 0; attempt < 160; attempt++) {
      const rowOrder = [...ordered];
      for (let i = rowOrder.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rowOrder[i], rowOrder[j]] = [rowOrder[j], rowOrder[i]];
      }
      const rows = rowOrder.map((item, i) => ({
        ...item,
        x: 890 + (Math.random() - 0.5) * 12,
        y: 563 + (i - (items.length - 1) / 2) * 46 + (Math.random() - 0.5) * 2,
        angle: (Math.random() - 0.5) * 1.6,
      }));
      if (!rows.every(fitsPlate)) continue;
      let score = 0;
      for (let i = 0; i < rows.length; i++)
        for (let j = i + 1; j < rows.length; j++)
          score += overlapDepth(rows[i], rows[j]) ** 2;
      if (score < bestScore) {
        bestScore = score;
        bestLayout = rows;
      }
      if (score === 0) break;
    }
  }
  if (bestLayout)
    for (const item of items) {
      const target = bestLayout.find((p) => p.id === item.id);
      Object.assign(item, { x: target.x, y: target.y, angle: target.angle });
    }
}

function fryCorners(p, padding = 4) {
  const a = (p.angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    h = p.length / 2 + padding;
  return [
    [-h, -24 - padding],
    [h, -24 - padding],
    [h, 14 + padding],
    [-h, 14 + padding],
  ].map(([x, y]) => ({ x: p.x + x * c - y * s, y: p.y + x * s + y * c }));
}

function overlapDepth(a, b) {
  const ca = fryCorners(a),
    cb = fryCorners(b);
  let depth = Infinity;
  for (const corners of [ca, cb])
    for (let i = 0; i < 2; i++) {
      const dx = corners[i + 1].x - corners[i].x,
        dy = corners[i + 1].y - corners[i].y,
        l = Math.hypot(dx, dy),
        nx = -dy / l,
        ny = dx / l;
      const ap = ca.map((p) => p.x * nx + p.y * ny),
        bp = cb.map((p) => p.x * nx + p.y * ny);
      const d =
        Math.min(Math.max(...ap), Math.max(...bp)) -
        Math.max(Math.min(...ap), Math.min(...bp));
      if (d <= 0) return 0;
      depth = Math.min(depth, d);
    }
  return depth;
}

function fitsPlate(p) {
  return fryCorners(p).every(
    (v) => ((v.x - 890) / 390) ** 2 + ((v.y - 558) / 235) ** 2 <= 1 && v.y > 315,
  );
}

function inPlate(x, y) {
  return ((x - PLATE.x) / PLATE.rx) ** 2 + ((y - PLATE.y) / PLATE.ry) ** 2 <= 1;
}

function moveFork() {
  if (active && inScene()) forkPosition = { x: inputX, y: inputY + forkTipOffset() };
}

function pickMousePressed() {
  if (!ready || !inScene()) return;
  if (!active) {
    // The idle fork occupies this rectangle, with tines pointing downward.
    if (
      Math.abs(inputX - forkPosition.x) < (inputType === "mouse" ? 30 : 55) &&
      inputY >= forkPosition.y - 678 &&
      inputY <= forkPosition.y
    ) {
      active = true;
      moveFork();
      setStatus("Place the fork tips on a fry. Hold to select words forward.");
    }
    return false;
  }
  if (picked.length >= MAX_PICKED) {
    setStatus("Your fork is full. Pour again to restart this test.");
    return false;
  }
  moveFork();
  let piece, local;
  for (const candidate of [...pieces].reverse()) {
    const angle = (-candidate.angle * Math.PI) / 180,
      dx = forkPosition.x - candidate.x,
      dy = forkPosition.y - candidate.y;
    const position = {
      x: dx * Math.cos(angle) - dy * Math.sin(angle),
      y: dx * Math.sin(angle) + dy * Math.cos(angle),
    };
    if (
      Math.abs(position.x) <= candidate.length / 2 + 8 &&
      position.y >= -30 &&
      position.y <= 22
    ) {
      piece = candidate;
      local = position;
      break;
    }
  }
  if (!piece) {
    setStatus("Place the fork tips over a fry, then hold.");
    return false;
  }
  const letterIndex = Math.max(
    0,
    Math.min(
      piece.words.join(" ").length - 1,
      Math.round((local.x + piece.length / 2 - (piece.inset ?? 20)) / piece.pitch),
    ),
  );
  let offset = 0,
    index = piece.words.findIndex((word) => {
      offset += word.length + 1;
      return letterIndex < offset;
    });
  if (index < 0) index = piece.words.length - 1;
  hold = { id: piece.id, index, lo: index, hi: index, letterIndex, started: millis() };
  setStatus("Hold to select more words to the right…");
  return false;
}

function pickMouseMoved() {
  moveFork();
}

function pickMouseDragged() {
  moveFork();
  return false;
}

function pickMouseReleased() {
  if (!hold) return;
  // Releasing outside cancels rather than unexpectedly cutting a memo.
  if (!inScene()) {
    hold = null;
    setStatus("Selection cancelled. Keep the mouse inside the scene.");
    return;
  }
  const piece = pieces.find((p) => p.id === hold.id);
  hold.hi = Math.min(
    piece.words.length - 1,
    hold.index + Math.floor((millis() - hold.started) / 450),
  );
  const { lo, hi } = hold,
    inset = piece.inset ?? 20;
  const wordStart = (index) =>
    piece.words.slice(0, index).reduce((sum, w) => sum + w.length + 1, 0);
  const cutStart = lo === 0 ? 0 : inset + (wordStart(lo) - 0.5) * piece.pitch;
  const cutEnd =
    hi === piece.words.length - 1
      ? piece.length
      : inset + (wordStart(hi + 1) - 0.5) * piece.pitch;
  function segment(from, to, left, right) {
    const result = makePiece(
      piece.words.slice(from, to),
      piece.x,
      piece.y,
      piece.angle,
      piece.memo,
    );
    result.length = right - left;
    result.pitch = piece.pitch;
    result.inset = inset + wordStart(from) * piece.pitch - left;
    return result;
  }
  const selected = segment(lo, hi + 1, cutStart, cutEnd);
  selected.gripOffset =
    selected.length / 2 - (inset + hold.letterIndex * piece.pitch - cutStart);
  picked.push(selected);
  pieces = pieces.filter((p) => p.id !== piece.id);
  const radians = (piece.angle * Math.PI) / 180;
  function remainder(from, to, left, right) {
    if (from >= to) return;
    const result = segment(from, to, left, right),
      shift = (left + right) / 2 - piece.length / 2;
    result.x += shift * Math.cos(radians);
    result.y += shift * Math.sin(radians);
    pieces.push(result);
  }
  remainder(0, lo, 0, cutStart);
  remainder(hi + 1, piece.words.length, cutEnd, piece.length);
  hold = null;
  setStatus("Snapped! Pick another piece. Original memos stay intact.");
  updateSelection();
  return false;
}

// 7. 场景三：咀嚼、重排和小票

function drawDigest() {
  image(assets.digest, 0, 0, 1600, 900);
  drawSteps(3);
  const elapsed = digestState === "chewing" ? millis() - digestStart : 0;
  if (digestState === "chewing" && elapsed >= 3200) {
    digestState = "done";
    syncUI();
    setStatus("A new line is ready. Save it or rearrange the same ingredients.");
  }
  const chew = Math.min(2, Math.floor(Math.max(0, elapsed - 400) / 800));
  const open =
    digestState !== "chewing" || (elapsed > 400 && (elapsed - 400) % 800 < 430);
  image(open ? assets.mouthOpen : assets.mouthClosed, 180, 450, 280, 390);
  if (digestState === "chewing" && open) {
    for (let i = 0; i < 6 - chew; i++) {
      push();
      translate(250 + (i % 3) * 52, 570 + Math.floor(i / 3) * 65);
      rotate(i * 0.4);
      noStroke();
      fill("#E5A646");
      rect(0, 0, Math.max(8, 60 - chew * 22), 16, 2);
      pop();
    }
  }
  if (currentReceipt) {
    const progress = digestState === "done" ? 1 : Math.min(1, elapsed / 2800);
    push();
    drawingContext.save();
    drawingContext.beginPath();
    drawingContext.rect(1230, 145, 300, 395);
    drawingContext.clip();
    translate(1240, 540 - 390 * progress);
    drawReceipt(currentReceipt, chew, digestState === "done");
    drawingContext.restore();
    pop();
  }
  image(assets.printer, 0, 0, 1600, 900);
  if (digestState === "ready") {
    // The fork faces the mouth; carried fries remain vertical across its tines.
    push();
    translate(mouthFork.x, mouthFork.y);
    rotate(-Math.PI / 2);
    image(forkImage, -24, -6, 48, 684);
    pop();
    picked.forEach((p, i) => {
      push();
      translate(mouthFork.x + 14 + i * 40, mouthFork.y + p.gripOffset);
      rotate(Math.PI / 2);
      drawFry(p);
      pop();
    });
    noStroke();
    fill("#5a2e28");
    textAlign(CENTER);
    textSize(22);
    text("Drag the fork into the mouth", 880, 330);
  }
}

function loadedForkHit(x, y) {
  if (x >= mouthFork.x - 10 && x <= mouthFork.x + 684 && Math.abs(y - mouthFork.y) < 32)
    return true;
  return picked.some(
    (p, i) =>
      Math.abs(x - (mouthFork.x + 14 + i * 40)) < 25 &&
      Math.abs(y - (mouthFork.y + p.gripOffset)) < p.length / 2 + 8,
  );
}

function startDigest() {
  digestState = "chewing";
  digestStart = millis();
  currentReceipt = makeReceipt();
  savedCurrent = false;
  syncUI();
  setStatus("Chewing… 1, 2, 3.");
}

function shuffledFragments(previous = "") {
  const fragments = picked.map((p) => p.words.join(" ").trim()).filter(Boolean);
  let result = "";
  for (let attempt = 0; attempt < 12; attempt++) {
    const shuffled = [...fragments];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    result = shuffled.join(" ");
    if (result !== previous) break;
  }
  return result;
}

function makeReceipt() {
  return {
    id: createRecordId(),
    date: new Date().toISOString(),
    line: shuffledFragments(),
    ingredients: picked.map((p) => ({ text: p.words.join(" "), memo: p.memo })),
    mode: "RANDOM COLLAGE",
  };
}

function drawReceipt(receipt, chew = 2, done = true) {
  image(assets.paper, 0, 0, 290, 390);
  image(assets.logo, 130, 22, 25, 34);
  noStroke();
  fill("#5a2e28");
  textAlign(CENTER, TOP);
  textSize(19);
  text("FRIES MEMO", 145, 65);
  textSize(9);
  text("TODAY'S INSPIRATION", 145, 88);
  stroke("#5a2e28");
  strokeWeight(1);
  line(22, 108, 268, 108);
  noStroke();
  textAlign(LEFT, TOP);
  textSize(10);
  text(
    new Date(receipt.date).toLocaleDateString("en-GB") +
      "  " +
      new Date(receipt.date).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    22,
    117,
  );
  textSize(8);
  text("TABLE 01", 220, 130);
  if (done || chew >= 1) {
    textSize(10);
    text("INGREDIENTS", 22, 144);
    receipt.ingredients.slice(0, 7).forEach((p, i) => {
      const label = p.text.length > 22 ? p.text.slice(0, 20) + "…" : p.text;
      textSize(10);
      text(label, 22, 164 + i * 14);
      textSize(8);
      text(p.memo, 220, 164 + i * 14);
    });
  }
  if (done || chew >= 2) {
    fill("#C9524A");
    textSize(10);
    text("DIGESTED ▸ NEW LINE", 22, 274);
    fill("#5a2e28");
    receiptText(
      done
        ? receipt.line
        : receipt.ingredients
            .map((p) => p.text)
            .reverse()
            .join(" "),
      22,
      294,
      244,
      12,
      15,
      4,
    );
  }
  for (let i = 0; i < 48; i++) {
    fill(i % 3 ? "#5a2e28" : "#fffdf8");
    rect(40 + i * 4, 376, 2, 9);
  }
}

function receiptText(value, x, y, maxWidth, fontSize, lineHeight, maxLines = 30) {
  textSize(fontSize);
  textAlign(LEFT, TOP);
  let lines = [],
    line = "";
  for (const word of value.split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (textWidth(candidate) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((line, i) => text(line, x, y + i * lineHeight));
  return Math.min(lines.length, maxLines) * lineHeight;
}

function saveReceipt() {
  if (!currentReceipt || savedCurrent) return;
  receipts.unshift(JSON.parse(JSON.stringify(currentReceipt)));
  savedCurrent = true;
  saveSnapStarted = millis();
  boardPage = 0;
  persist();
  enterScene("board");
  setStatus("Snap! Your new receipt is pinned to the board.");
}

function rearrangeReceipt() {
  if (!currentReceipt) return;
  if (picked.length < 2) {
    setStatus(
      "This receipt has one fragment. Pick more fragments to create different arrangements.",
    );
    return;
  }
  currentReceipt = {
    ...currentReceipt,
    id: createRecordId(),
    date: new Date().toISOString(),
    line: shuffledFragments(currentReceipt.line),
  };
  savedCurrent = false;
  syncUI();
  setStatus("Same ingredients, a new arrangement.");
}

// 8. 收藏磁吸板

function drawBoard() {
  image(assets.board, 0, 0, 1600, 900);
  noStroke();
  fill("#5a2e28");
  textAlign(LEFT, TOP);
  textSize(23);
  text(`INSPIRATION BOARD · ${receipts.length}`, 260, 47);
  if (!receipts.length) {
    textAlign(CENTER, CENTER);
    textSize(25);
    text("Your next unexpected thought belongs here.", 800, 430);
  }
  receipts.slice(boardPage * 8, boardPage * 8 + 8).forEach((r, i) => {
    const s = boardPosition(i);
    push();
    const age = (millis() - saveSnapStarted) / 650;
    const entering =
      boardPage === 0 && i === 0 && r.id === currentReceipt?.id && age >= 0 && age < 1;
    const arrival = entering ? ease(age) : 1;
    translate(s.x + (1 - arrival) * 650, s.y - (1 - arrival) * 180);
    scale(entering ? 0.8 + 0.2 * arrival : 1);
    rotate(((i % 2 ? 2 : -2) * Math.PI) / 180);
    image(assets.boardPaper, 0, 0, 214, 254);
    image(assets[["red", "yellow", "green", "blue"][i % 4]], 84, -12, 40, 40);
    noStroke();
    fill("#5a2e28");
    textAlign(CENTER, TOP);
    textSize(15);
    text("FRIES MEMO", 107, 34);
    textSize(9);
    text(new Date(r.date).toLocaleDateString("en-GB"), 107, 62);
    fill("#c9524a");
    textAlign(LEFT);
    textSize(10);
    text("DIGESTED", 17, 95);
    fill("#5a2e28");
    receiptText(r.line, 17, 116, 180, 14, 19, 6);
    pop();
  });
}

function boardPosition(i) {
  return { x: 210 + (i % 4) * 310, y: 180 + Math.floor(i / 4) * 295 };
}

function boardHit(x, y) {
  for (let i = 0; i < 8; i++) {
    const s = boardPosition(i);
    if (x > s.x - 10 && x < s.x + 224 && y > s.y - 10 && y < s.y + 264) {
      const index = boardPage * 8 + i;
      return index < receipts.length ? index : null;
    }
  }
  return null;
}

function openReceipt(receipt) {
  const article = ui("receipt-detail-content");
  article.replaceChildren();
  function add(tag, value) {
    const e = document.createElement(tag);
    e.textContent = value;
    article.append(e);
  }
  add("h2", "FRIES MEMO");
  add("small", new Date(receipt.date).toLocaleString("en-GB"));
  add("h3", "DIGESTED ▸ NEW LINE");
  add("p", receipt.line);
  add("h3", "INGREDIENTS");
  receipt.ingredients.forEach((p) => add("p", `${p.text} — ${p.memo}`));
  ui("receipt-detail").showModal();
}

// 9. 场景切换、界面和本地保存

function initFlow() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (
      stored &&
      Array.isArray(stored.boxes) &&
      Array.isArray(stored.receipts) &&
      stored.boxes.every(
        (b) =>
          typeof b.name === "string" &&
          Array.isArray(b.memos) &&
          b.memos.every((m) => typeof m.text === "string"),
      )
    ) {
      boxes = stored.boxes;
      receipts = stored.receipts;
      orderNo = stored.orderNo || 1;
      work = (stored.work || []).map((m, i) => workPiece(m, i));
    }
  } catch (error) {
    console.warn("Could not restore saved session", error);
  }
  if (!boxes.length) {
    boxes = [
      {
        id: "daily",
        name: "Daily Life",
        memos: [
          { id: 1, text: "The rain stayed all afternoon." },
          { id: 2, text: "I found a quiet corner." },
          { id: 3, text: "Tomorrow feels like an open window." },
        ],
      },
      { id: "ideas", name: "Ideas", memos: [] },
      { id: "poetry", name: "Poetry", memos: [] },
    ];
    orderNo = 4;
  }
  ui("shelf-prev").onclick = () => setShelf(shelfPage - 1);
  ui("shelf-next").onclick = () => setShelf(shelfPage + 1);
  ui("order").addEventListener("submit", fryOrder);
  ui("memo-input").addEventListener(
    "input",
    () =>
      (ui("char-count").textContent =
        ui("memo-input").value.length + " / " + MEMO_CHAR_LIMIT),
  );
  ui("memo-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      ui("order").requestSubmit();
    }
  });
  ui("archive").onclick = () => enterScene("board");
  ui("back").onclick = goBack;
  ui("next").onclick = goNext;
  ui("reset").onclick = pourSelectedBox;
  ui("save").onclick = saveReceipt;
  ui("rearrange").onclick = rearrangeReceipt;
  ui("previous-page").onclick = () => {
    boardPage = Math.max(0, boardPage - 1);
    syncUI();
  };
  ui("next-page").onclick = () => {
    boardPage = Math.min(Math.max(0, Math.ceil(receipts.length / 8) - 1), boardPage + 1);
    syncUI();
  };
  ui("new-box").addEventListener("close", () => {
    if (ui("new-box").returnValue !== "create") return;
    const name = ui("box-name").value.trim();
    if (!name) return;
    boxes.push({ id: createRecordId(), name, memos: [] });
    setShelf(Math.floor((boxes.length - 1) / 6));
    persist();
    syncUI();
  });
  ui("close-detail").onclick = () => ui("receipt-detail").close();
  enterScene("kitchen");
  persist();
}

function enterScene(next) {
  hold = null;
  dragMemo = null;
  shelfGesture = null;
  mouthDragging = false;
  scene = next;
  if (next === "kitchen")
    setStatus("Write a memo, fry it, and drag it into a box. Select a box to continue.");
  if (next === "pick")
    setStatus(
      pourState === "ready"
        ? "Drag the fries box over the plate, then release to pour."
        : "Click the fork. Hold a letter to select words forward, then release.",
    );
  if (next === "digest") setStatus("Drag the loaded fork into the mouth.");
  if (next === "board")
    setStatus(
      receipts.length
        ? "Click a receipt to read it."
        : "Your inspiration board is waiting for its first receipt.",
    );
  if (next === "kitchen" || next === "board") ui("selection").textContent = "";
  syncUI();
}

function goNext() {
  if (scene === "kitchen") {
    pourSelectedBox();
    enterScene("pick");
  } else if (scene === "pick" && picked.length) {
    digestState = "ready";
    currentReceipt = null;
    savedCurrent = false;
    mouthFork = { x: 900, y: 620 };
    enterScene("digest");
  }
}

function goBack() {
  if (scene === "pick" || scene === "board") enterScene("kitchen");
  else if (scene === "digest") enterScene("pick");
}

function syncUI() {
  ui("shelf-pages").hidden = scene !== "kitchen";
  ui("shelf-label").textContent = "SHELF " + (shelfPage + 1);
  ui("shelf-prev").disabled = shelfPage === 0;
  ui("shelf-next").disabled = shelfPage >= Math.floor(boxes.length / 6);
  ui("order").hidden = scene !== "kitchen";
  ui("archive").hidden = scene !== "kitchen";
  ui("back").hidden = scene === "kitchen";
  ui("next").hidden = !(
    (scene === "kitchen" &&
      selectedBox &&
      boxes.find((b) => b.id === selectedBox)?.memos.length) ||
    (scene === "pick" && picked.length)
  );
  ui("reset").hidden = scene !== "pick";
  ui("receipt-actions").hidden = scene !== "digest" || digestState !== "done";
  ui("board-pages").hidden = scene !== "board";
  ui("order-number").textContent = String(orderNo).padStart(4, "0");
  ui("save").disabled = savedCurrent;
  ui("save").textContent = savedCurrent ? "Saved" : "Save";
  const pages = Math.max(1, Math.ceil(receipts.length / 8));
  ui("page-label").textContent = `${boardPage + 1} / ${pages}`;
  ui("previous-page").disabled = boardPage === 0;
  ui("next-page").disabled = boardPage >= pages - 1;
}

function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        boxes,
        receipts,
        orderNo,
        work: work.map((p) => ({ id: p.originalId, text: p.words.join(" ") })),
      }),
    );
  } catch (error) {
    setStatus(
      "Storage is full or unavailable. Keep this page open to retain your session.",
    );
  }
}

function setStatus(message) {
  statusNode.textContent = message;
}

function updateSelection() {
  document.querySelector("#selection").textContent = picked.length
    ? picked.map((p) => `${p.words.join(" ")} [${p.memo}]`).join(" / ")
    : "Your fork is empty.";
}

// 10. 素材加载和通用绘图工具

async function loadFlowAssets() {
  await Promise.all(
    Object.entries(assetFiles).map(async ([key, file]) => {
      assets[key] = await loadSvg("assets/" + file);
    }),
  );
}

async function loadSvg(path) {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const source = new Image();
    source.src = path;
    await source.decode();
    const buffer = document.createElement("canvas");
    buffer.width = source.naturalWidth;
    buffer.height = source.naturalHeight;
    buffer.getContext("2d").drawImage(source, 0, 0);
    return await loadImage(buffer.toDataURL("image/png"));
  } catch (error) {
    throw new Error(path + " — " + error.message);
  }
}

function drawSteps(step) {
  image(assets["dots" + step], 258, 32, 145, 57);
}

function drawFry(piece, selected = null, heat = 1) {
  const h = piece.length / 2;
  polygon(
    [
      [-h, -24],
      [h - 10, -24],
      [h, -10],
      [-h + 10, -10],
    ],
    lerpColor(color("#F7EDCB"), color("#FAD68A"), heat),
  );
  polygon(
    [
      [-h + 10, -10],
      [h, -10],
      [h, 14],
      [-h + 10, 14],
    ],
    lerpColor(color("#EADBA6"), color("#E5A646"), heat),
  );
  polygon(
    [
      [-h, -24],
      [-h + 10, -10],
      [-h + 10, 14],
      [-h, 0],
    ],
    lerpColor(color("#DCC688"), color("#E08A1E"), heat),
  );
  const pitch = piece.pitch,
    inset = piece.inset ?? 20;
  textSize(Math.min(17, pitch / 0.62));
  textAlign(CENTER, BASELINE);
  let offset = 0;
  piece.words.forEach((word, i) => {
    const start = -h + inset + offset * pitch;
    noStroke();
    if (selected && i >= selected.lo && i <= selected.hi) {
      fill("#fff3b0");
      rect(start - pitch / 2, -9, word.length * pitch, 22, 3);
    }
    fill("#5A2E28");
    [...word].forEach((letter, j) => text(letter, start + j * pitch, 7));
    offset += word.length + 1;
  });
}

function polygon(points, color) {
  fill(color);
  stroke("#5A2E28");
  strokeWeight(4);
  strokeJoin(ROUND);
  beginShape();
  for (const [x, y] of points) vertex(x, y);
  endShape(CLOSE);
}

function lengthFor(value) {
  return value.length >= 20 ? 460 : Math.min(460, Math.max(160, 90 + 18 * value.length));
}

function makePiece(words, x, y, angle, memo) {
  const length = lengthFor(words.join(" "));
  return {
    id: nextId++,
    words,
    x,
    y,
    angle,
    memo,
    length,
    pitch: (length - 40) / words.join(" ").length,
  };
}

function inScene() {
  return inputX >= 0 && inputY >= 0 && inputX <= width && inputY <= height;
}

function ease(t) {
  t = Math.max(0, Math.min(1, t));
  return 1 - (1 - t) ** 3;
}

// 记录编号不是安全令牌；兼容 iPad 通过局域网 HTTP 打开的页面。
let recordIdCounter = 0;
function createRecordId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  recordIdCounter += 1;
  return "memo-" + Date.now().toString(36) + "-" +
    recordIdCounter.toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}