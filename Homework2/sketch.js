const Engine = Matter.Engine;
const Composite = Matter.Composite;
const Bodies = Matter.Bodies;
const Body = Matter.Body;
const Vertices = Matter.Vertices;
const Constraint = Matter.Constraint; //绳子
const Events = Matter.Events;         //收到碰撞通知

let engine;
let drops = [];
let startX = 0;
let startY = 0;
let pressing = false;
let windForce = 0;
let windFrames = 0;
let windCanBreak = false;
let maxWind = 0.0035;
let safeRange = 0.85;
let hitLimit = 3;
let windStarted = false;

function setup() {
  let canvas = createCanvas(814, 848);
  canvas.parent('sketch');
  engine = Engine.create();
  Events.on(engine, 'collisionStart', countCollisions);
  createDrops();
}

function createDrops() {
  // 重来之前，也要把旧身体和旧绳子从物理世界清掉。
  for (let d of drops) d.remove();
  drops = [];
  windForce = 0;
  windFrames = 0;
  windCanBreak = false;
  pressing = false;
  windStarted = false;

  // 固定点 x、固定点 y、线长、水滴肚子的半径、颜色。
  drops.push(new Drop(80, 70, 630, 34, '#a2afff'));
  drops.push(new Drop(165, 70, 420, 40, '#fff43b'));
  drops.push(new Drop(170, 70, 213, 36, '#46c6f2'));
  drops.push(new Drop(215, 70, 490, 42, '#aff2fc'));
  drops.push(new Drop(275, 70, 345, 46, '#dcff8c'));
  drops.push(new Drop(150, 70, 674, 35, '#ff80a3'));
  drops.push(new Drop(480, 70, 471, 46, '#9aff7d'));
  drops.push(new Drop(565, 70, 300, 36, '#ff9208'));
  drops.push(new Drop(575, 70, 465, 40, '#ffd0e0'));
  drops.push(new Drop(625, 70, 734, 42, '#ff888b'));
  drops.push(new Drop(675, 70, 337, 42, '#ffcc00'));
  drops.push(new Drop(650, 70, 537, 36, '#00e8d8'));
}

function draw() {
  // 一次 swipe 的风持续一小段时间，再慢慢减弱。
  if (windFrames > 0) {
    for (let d of drops) {
      if (!d.broken) Body.applyForce(d.body, d.body.position, { x: windForce * d.body.mass, y: 0 });
    }
    windForce *= 0.97;
    windFrames--;
  }
  Engine.update(engine, 1000 / 60);
  background('#99fbe5');

  // 摆幅超过安全范围，一次 Swipe 最多断一根。
  if (windCanBreak) {
    for (let d of drops) {
      if (!d.broken && abs(d.body.position.x - d.x) > d.lineLength * safeRange) {
        d.breakLine();
        windCanBreak = false;
        break;
      }
    }
  }
  for (let d of drops) d.display();
  drawCloud();

  // 真正删除：水滴尖端也离开画面后，从后往前删。
  for (let i = drops.length - 1; i >= 0; i--) {
    if (drops[i].broken && drops[i].body.position.y - 3 * drops[i].size > height) {
      drops[i].remove();
      drops.splice(i, 1);
    }
  }
}

function drawCloud() {
  noStroke();
  fill(255);
  rect(0, 0, width, 65);
  ellipse(42, 40, 150, 150);
  ellipse(123, 27, 135, 140);
  ellipse(207, 63, 133, 143);
  ellipse(324, 30, 140, 135);
  ellipse(440, 64, 142, 154);
  ellipse(539, 60, 159, 183);
  ellipse(641, 65, 139, 162);
  ellipse(777, 65, 146, 173);
}

function mousePressed() {
  if (mouseX < 0 || mouseX > width || mouseY < 0 || mouseY > height) return;
  startX = mouseX;
  startY = mouseY;
  pressing = true;
  return false;
}

function mouseReleased() {
  if (!pressing) return;
  pressing = false;
  let distance = mouseX - startX;
  let vertical = mouseY - startY;

  // 点击：松手时只移动了一点点，才算点击。
  if (abs(distance) < 10 && abs(vertical) < 10) {
    for (let d of drops) {
      if (!d.broken && d.contains(startX, startY) && d.contains(mouseX, mouseY)) {
        d.breakLine();
        break;
      }
    }
  }

  // Swipe 产生风：距离有正负，所以左右方向也有正负。
  if (abs(distance) > 20 && abs(distance) > abs(vertical)) {
    windForce = map(constrain(distance, -700, 700), -700, 700, -maxWind, maxWind);
    windFrames = 45;
    windCanBreak = true;
    windStarted = true;
  }
  return false;
}

function countCollisions(event) {
  // 第一次 Swipe 后才开始计算碰撞。
  if (!windStarted) return;
  for (let pair of event.pairs) {
    let first;
    let second;
    for (let d of drops) {
      if (d.body === pair.bodyA) first = d;
      if (d.body === pair.bodyB) second = d;
    }
    // 只算两个仍然挂着的水滴；持续贴着不会每一帧都加次数。
    if (first && second && !first.broken && !second.broken) {
      first.hits++;
      second.hits++;
      if (first.hits >= hitLimit) first.breakLine();
      if (second.hits >= hitLimit) second.breakLine();
    }
  }
}

class Drop {
  constructor(x, y, lineLength, size, color) {
    this.x = x;
    this.y = y;
    this.lineLength = lineLength;
    this.size = size;
    this.color = color;
    this.broken = false;
    this.hits = 0;
    // 创建水滴
    this.body = Bodies.circle(this.x, this.y + this.lineLength, this.size, { frictionAir: 0.012, restitution: 0.8 });
    // 创建线
    this.constraint = Constraint.create({
      pointA: { x: this.x, y: this.y },
      bodyB: this.body,
      length: lineLength,
      stiffness: 0.95,
      damping: 0.015
    });
    Composite.add(engine.world, [this.body, this.constraint]);
  }

  display() {
    let pos = this.body.position;
    let r = this.size;
    if (!this.broken) {
      // 水滴保持竖直，线只连接到顶部尖端。
      stroke('#639b89');
      strokeWeight(0.8);
      line(this.x, this.y, pos.x, pos.y - 1.7 * r);
    }
    push();
    translate(pos.x, pos.y);
    noStroke();
    fill(this.color);
    beginShape();
    // 横向缩到原来的 72%，高度不变，身体仍然是圆形。
    vertex(0, -1.7 * r);
    bezierVertex(-0.1296 * r, -1.1 * r, -0.72 * r, -0.5 * r, -0.72 * r, 0.1 * r);
    bezierVertex(-0.72 * r, 0.65 * r, -0.396 * r, r, 0, r);
    bezierVertex(0.396 * r, r, 0.72 * r, 0.65 * r, 0.72 * r, 0.1 * r);
    bezierVertex(0.72 * r, -0.5 * r, 0.1296 * r, -1.1 * r, 0, -1.7 * r);
    endShape(CLOSE);
    if (this.hits > 0) {
      fill('#28564d');
      textAlign(CENTER, CENTER);
      textSize(12);
      text(this.hits + '/' + hitLimit, 0, 0);
    }
    pop();
  }

  contains(x, y) {
    // 肚子用老师的判断；上方尖端补一个简单的点击范围。
    if (Vertices.contains(this.body.vertices, { x: x, y: y })) return true;
    let dx = x - this.body.position.x;
    let dy = y - this.body.position.y;
    return dy >= -1.7 * this.size - 1 && dy <= 0 && abs(dx) <= (dy + 1.7 * this.size) / 1.7 + 1;
  }

  // 断线
  breakLine() {
    if (this.broken) return;
    this.broken = true;
    Composite.remove(engine.world, this.constraint);
  }

  // 真正删除
  remove() {
    Composite.remove(engine.world, this.constraint);
    Composite.remove(engine.world, this.body);
  }
}
