// Path-traces the library's light map. Run through bake.mjs, not directly.
//   bake <scene.bin> <out.ppm> <samples> <white>
// Each lit texel stores the light arriving there: surface colour = texel * albedo.

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { float x, y, z; } V;
static inline V v3(float x, float y, float z) { return (V){x, y, z}; }
static inline V add(V a, V b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V mul(V a, float s) { return v3(a.x * s, a.y * s, a.z * s); }
static inline V vmul(V a, V b) { return v3(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline V norm(V a) { return mul(a, 1.0f / sqrtf(dot(a, a) + 1e-20f)); }
static inline float lum(V a) { return a.x * 0.2126f + a.y * 0.7152f + a.z * 0.0722f; }

typedef struct { V dir, right, up, centre; float hw, hh, cols, rows, bar, blur; V colour; } Sun;
typedef struct { V p, n, u, v, colour; } Area;

static uint32_t nv, nt, size_;
static V *P, *N, *A;
static float *UV;
static uint32_t *I;
static Sun sun;
static Area *areas;
static int nareas;
static V above, below;

// ── triangles and their tree ────────────────────────────────────────────────

typedef struct { V a, e1, e2; uint32_t id; } Tri;
typedef struct { V lo, hi; uint32_t first, count; } Node; // count 0: children at first, first + 1
static Tri *T;
static Node *nodes;
static uint32_t nnodes = 1;
static V *centroid;

static inline float axis(V a, int k) { return k == 0 ? a.x : k == 1 ? a.y : a.z; }
static inline V vmin(V a, V b) { return v3(fminf(a.x, b.x), fminf(a.y, b.y), fminf(a.z, b.z)); }
static inline V vmax(V a, V b) { return v3(fmaxf(a.x, b.x), fmaxf(a.y, b.y), fmaxf(a.z, b.z)); }
static float half_area(V lo, V hi) { V d = sub(hi, lo); return d.x < 0 ? 0 : d.x * d.y + d.y * d.z + d.z * d.x; }
static void grow(V *lo, V *hi, const Tri *t) {
  V b = add(t->a, t->e1), c = add(t->a, t->e2);
  *lo = vmin(*lo, vmin(t->a, vmin(b, c)));
  *hi = vmax(*hi, vmax(t->a, vmax(b, c)));
}

#define BINS 16
static void split(uint32_t at) {
  Node *n = &nodes[at];
  n->lo = v3(1e9f, 1e9f, 1e9f);
  n->hi = v3(-1e9f, -1e9f, -1e9f);
  V clo = n->lo, chi = n->hi;
  for (uint32_t i = n->first; i < n->first + n->count; i++) {
    grow(&n->lo, &n->hi, &T[i]);
    clo = vmin(clo, centroid[T[i].id]);
    chi = vmax(chi, centroid[T[i].id]);
  }
  if (n->count <= 3) return;
  float best = half_area(n->lo, n->hi) * n->count;
  int bk = -1, bb = 0;
  for (int k = 0; k < 3; k++) {
    float lo = axis(clo, k), extent = axis(chi, k) - lo;
    if (extent < 1e-7f) continue;
    V blo[BINS], bhi[BINS];
    uint32_t bc[BINS] = {0};
    for (int b = 0; b < BINS; b++) blo[b] = v3(1e9f, 1e9f, 1e9f), bhi[b] = v3(-1e9f, -1e9f, -1e9f);
    for (uint32_t i = n->first; i < n->first + n->count; i++) {
      int b = (int)((axis(centroid[T[i].id], k) - lo) / extent * BINS);
      if (b >= BINS) b = BINS - 1;
      bc[b]++;
      grow(&blo[b], &bhi[b], &T[i]);
    }
    float right[BINS];
    V lo2 = v3(1e9f, 1e9f, 1e9f), hi2 = v3(-1e9f, -1e9f, -1e9f);
    uint32_t c = 0;
    for (int b = BINS - 1; b > 0; b--) {
      lo2 = vmin(lo2, blo[b]), hi2 = vmax(hi2, bhi[b]), c += bc[b];
      right[b] = half_area(lo2, hi2) * c;
    }
    lo2 = v3(1e9f, 1e9f, 1e9f), hi2 = v3(-1e9f, -1e9f, -1e9f), c = 0;
    for (int b = 0; b < BINS - 1; b++) {
      lo2 = vmin(lo2, blo[b]), hi2 = vmax(hi2, bhi[b]), c += bc[b];
      float cost = half_area(lo2, hi2) * c + right[b + 1];
      if (c && c < n->count && cost < best) best = cost, bk = k, bb = b;
    }
  }
  if (bk < 0) return;
  float lo = axis(clo, bk), extent = axis(chi, bk) - lo;
  uint32_t i = n->first, j = n->first + n->count - 1;
  while (i <= j && j != UINT32_MAX) {
    int b = (int)((axis(centroid[T[i].id], bk) - lo) / extent * BINS);
    if (b >= BINS) b = BINS - 1;
    if (b <= bb) i++;
    else {
      Tri t = T[i];
      T[i] = T[j];
      T[j--] = t;
    }
  }
  uint32_t left = i - n->first;
  if (!left || left == n->count) return;
  uint32_t kids = nnodes;
  nnodes += 2;
  nodes[kids] = (Node){.first = n->first, .count = left};
  nodes[kids + 1] = (Node){.first = i, .count = n->count - left};
  n->first = kids;
  n->count = 0;
  split(kids);
  split(kids + 1);
}

static inline float box(const Node *n, V o, V inv, float far) {
  float x1 = (n->lo.x - o.x) * inv.x, x2 = (n->hi.x - o.x) * inv.x;
  float y1 = (n->lo.y - o.y) * inv.y, y2 = (n->hi.y - o.y) * inv.y;
  float z1 = (n->lo.z - o.z) * inv.z, z2 = (n->hi.z - o.z) * inv.z;
  float in = fmaxf(fmaxf(fminf(x1, x2), fminf(y1, y2)), fmaxf(fminf(z1, z2), 0));
  float out = fminf(fminf(fmaxf(x1, x2), fmaxf(y1, y2)), fminf(fmaxf(z1, z2), far));
  return in <= out ? in : 1e30f;
}

typedef struct { float t, u, v; uint32_t id; V g; } Hit;

static int trace(V o, V d, float far, int any, Hit *hit) {
  V inv = v3(1 / (fabsf(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (fabsf(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (fabsf(d.z) < 1e-9f ? 1e-9f : d.z));
  uint32_t stack[64], at = 0;
  int depth = 0, found = 0;
  for (;;) {
    const Node *n = &nodes[at];
    if (n->count) {
      for (uint32_t i = n->first; i < n->first + n->count; i++) {
        const Tri *t = &T[i];
        V p = cross(d, t->e2);
        float det = dot(t->e1, p);
        if (fabsf(det) < 1e-12f) continue;
        float f = 1 / det;
        V s = sub(o, t->a);
        float u = f * dot(s, p);
        if (u < 0 || u > 1) continue;
        V q = cross(s, t->e1);
        float v = f * dot(d, q);
        if (v < 0 || u + v > 1) continue;
        float dist = f * dot(t->e2, q);
        if (dist > 1e-5f && dist < far) {
          if (any) return 1;
          far = dist;
          found = 1;
          *hit = (Hit){dist, u, v, t->id, cross(t->e1, t->e2)};
        }
      }
    } else {
      uint32_t a = n->first, b = a + 1;
      float ta = box(&nodes[a], o, inv, far), tb = box(&nodes[b], o, inv, far);
      if (ta > tb) {
        uint32_t k = a;
        a = b, b = k;
        float x = ta;
        ta = tb, tb = x;
      }
      if (ta < 1e30f) {
        if (tb < 1e30f) stack[depth++] = b;
        at = a;
        continue;
      }
    }
    if (!depth) return found;
    at = stack[--depth];
  }
}

// ── light ───────────────────────────────────────────────────────────────────

typedef uint32_t Rng;
static inline float rnd(Rng *s) {
  *s = *s * 747796405u + 2891336453u;
  uint32_t w = ((*s >> ((*s >> 28) + 4)) ^ *s) * 277803737u;
  return ((w >> 22) ^ w) * 2.3283064e-10f;
}

static V cosine(V n, float r1, float r2) {
  float a = 6.2831853f * r1, r = sqrtf(r2);
  V t = norm(fabsf(n.y) < 0.9f ? cross(v3(0, 1, 0), n) : cross(v3(1, 0, 0), n)), b = cross(n, t);
  return norm(add(add(mul(t, r * cosf(a)), mul(b, r * sinf(a))), mul(n, sqrtf(fmaxf(0, 1 - r2)))));
}

// Is this point inside the patch of sun the window lets through?
static int in_window(V p, float jx, float jy) {
  V q = sub(p, sun.centre);
  float x = (dot(q, sun.right) + jx) / sun.hw, y = (dot(q, sun.up) + jy) / sun.hh;
  if (fabsf(x) > 1 || fabsf(y) > 1) return 0;
  float cx = (x * 0.5f + 0.5f) * sun.cols, cy = (y * 0.5f + 0.5f) * sun.rows;
  cx -= floorf(cx), cy -= floorf(cy);
  float bx = sun.bar * sun.cols / (2 * sun.hw) * 0.5f, by = sun.bar * sun.rows / (2 * sun.hh) * 0.5f;
  return cx > bx && cx < 1 - bx && cy > by && cy < 1 - by;
}

static V direct(V p, V n, V g, Rng *s) {
  V sum = v3(0, 0, 0);
  float c = dot(n, sun.dir);
  if (c > 0 && dot(g, sun.dir) > 0) {
    float a = 6.2831853f * rnd(s), r = sqrtf(rnd(s));
    float jx = r * cosf(a), jy = r * sinf(a);
    if (in_window(p, jx * sun.blur, jy * sun.blur)) {
      V d = norm(add(sun.dir, add(mul(sun.right, jx * 0.022f), mul(sun.up, jy * 0.022f))));
      if (!trace(p, d, 1e9f, 1, 0)) sum = add(sum, mul(sun.colour, c));
    }
  }
  for (int k = 0; k < nareas; k++) {
    Area *l = &areas[k];
    V q = add(l->p, add(mul(l->u, rnd(s) * 2 - 1), mul(l->v, rnd(s) * 2 - 1)));
    V d = sub(q, p);
    float r2 = dot(d, d), r = sqrtf(r2);
    d = mul(d, 1 / r);
    float cs = dot(n, d), cl = -dot(l->n, d);
    if (cs <= 0 || cl <= 0 || dot(g, d) <= 0) continue;
    if (trace(p, d, r - 1e-3f, 1, 0)) continue;
    float area = 4 * sqrtf(dot(l->u, l->u) * dot(l->v, l->v));
    sum = add(sum, mul(l->colour, cs * cl * area / (3.14159265f * r2)));
  }
  return sum;
}

// The light leaving a surface is read from the map the last pass made, so one
// bounce per sample is enough: every pass adds another.
static V gather(V p, V n, V g, float r1, float r2, const V *last, Rng *s) {
  V sum = direct(p, n, g, s), d = cosine(n, r1, r2);
  if (!last || dot(d, g) <= 0) return sum;
  Hit h;
  if (!trace(p, d, 1e9f, 0, &h)) {
    float up = d.y * 0.5f + 0.5f, room = d.z > 0 ? 1 : 0.35f;
    return add(sum, mul(add(mul(above, up), mul(below, 1 - up)), room));
  }
  uint32_t *i = &I[h.id * 3];
  float w = 1 - h.u - h.v;
  int x = (UV[i[0] * 2] * w + UV[i[1] * 2] * h.u + UV[i[2] * 2] * h.v) * size_;
  int y = (UV[i[0] * 2 + 1] * w + UV[i[1] * 2 + 1] * h.u + UV[i[2] * 2 + 1] * h.v) * size_;
  V albedo = add(mul(A[i[0]], w), add(mul(A[i[1]], h.u), mul(A[i[2]], h.v)));
  return add(sum, vmul(albedo, last[y * size_ + x]));
}

// ── the map ─────────────────────────────────────────────────────────────────

typedef struct { V p, n, g; int32_t chart; } Texel;

static void rasterize(Texel *map) {
  for (uint32_t t = 0; t < nt; t++) {
    uint32_t *i = &I[t * 3];
    float x[3], y[3];
    for (int k = 0; k < 3; k++) x[k] = UV[i[k] * 2] * size_, y[k] = UV[i[k] * 2 + 1] * size_;
    float det = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
    if (fabsf(det) < 1e-9f) continue;
    V g = cross(sub(P[i[1]], P[i[0]]), sub(P[i[2]], P[i[0]]));
    if (dot(g, g) < 1e-18f) continue;
    g = norm(g);
    int x0 = floorf(fminf(x[0], fminf(x[1], x[2]))), x1 = ceilf(fmaxf(x[0], fmaxf(x[1], x[2])));
    int y0 = floorf(fminf(y[0], fminf(y[1], y[2]))), y1 = ceilf(fmaxf(y[0], fmaxf(y[1], y[2])));
    for (int py = y0; py < y1; py++) for (int px = x0; px < x1; px++) {
      float cx = px + 0.5f - x[0], cy = py + 0.5f - y[0];
      float u = (cx * (y[2] - y[0]) - (x[2] - x[0]) * cy) / det, v = ((x[1] - x[0]) * cy - cx * (y[1] - y[0])) / det;
      if (u < -1e-4f || v < -1e-4f || u + v > 1.0001f) continue;
      float w = 1 - u - v;
      Texel *q = &map[py * size_ + px];
      q->n = norm(add(mul(N[i[0]], w), add(mul(N[i[1]], u), mul(N[i[2]], v))));
      q->g = dot(g, q->n) < 0 ? mul(g, -1) : g;
      q->p = add(add(mul(P[i[0]], w), add(mul(P[i[1]], u), mul(P[i[2]], v))), mul(q->g, 2e-4f));
      q->chart = 1;
    }
  }
}

// charts never touch, so each island of covered texels is one surface
static void name_charts(Texel *map) {
  uint32_t n = size_ * size_, *stack = malloc(n * sizeof *stack), next = 2;
  for (uint32_t i = 0; i < n; i++) {
    if (map[i].chart != 1) continue;
    uint32_t top = 0;
    stack[top++] = i;
    map[i].chart = next;
    while (top) {
      uint32_t at = stack[--top], x = at % size_, y = at / size_;
      uint32_t near[4] = {x ? at - 1 : at, x + 1 < size_ ? at + 1 : at, y ? at - size_ : at, y + 1 < size_ ? at + size_ : at};
      for (int k = 0; k < 4; k++) if (map[near[k]].chart == 1) map[near[k]].chart = next, stack[top++] = near[k];
    }
    next++;
  }
  free(stack);
}

// smooths the grain but keeps shadow edges, surface edges and charts apart
static void denoise(Texel *map, V *light, float strength) {
  V *out = malloc(size_ * size_ * sizeof *out);
  for (int step = 1; step <= 4; step *= 2) {
    #pragma omp parallel for schedule(dynamic, 16)
    for (int y = 0; y < (int)size_; y++) for (int x = 0; x < (int)size_; x++) {
      uint32_t at = y * size_ + x;
      if (!map[at].chart) continue;
      V c = light[at], sum = mul(c, 1);
      float weight = 1, lc = lum(c);
      for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
        int qx = x + dx * step, qy = y + dy * step;
        if ((!dx && !dy) || qx < 0 || qy < 0 || qx >= (int)size_ || qy >= (int)size_) continue;
        uint32_t q = qy * size_ + qx;
        if (map[q].chart != map[at].chart) continue;
        float facing = fmaxf(0, dot(map[q].n, map[at].n)), l = lum(light[q]);
        float e = (l - lc) / (strength * (0.5f * (l + lc) + 0.004f));
        float w = expf(-(dx * dx + dy * dy) * 0.35f - e * e) * facing * facing * facing * facing * facing * facing;
        sum = add(sum, mul(light[q], w));
        weight += w;
      }
      out[at] = mul(sum, 1 / weight);
    }
    for (uint32_t i = 0; i < size_ * size_; i++) if (map[i].chart) light[i] = out[i];
    strength *= 0.6f;
  }
  free(out);
}

static void spread(Texel *map, V *light) {
  for (int pass = 0; pass < 3; pass++) {
    uint8_t *found = calloc(size_ * size_, 1);
    for (int y = 0; y < (int)size_; y++) for (int x = 0; x < (int)size_; x++) {
      uint32_t at = y * size_ + x;
      if (map[at].chart) continue;
      V sum = v3(0, 0, 0);
      int n = 0;
      for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        int qx = x + dx, qy = y + dy;
        if (qx < 0 || qy < 0 || qx >= (int)size_ || qy >= (int)size_) continue;
        uint32_t q = qy * size_ + qx;
        if (map[q].chart) sum = add(sum, light[q]), n++;
      }
      if (n) light[at] = mul(sum, 1.0f / n), found[at] = 1;
    }
    for (uint32_t i = 0; i < size_ * size_; i++) if (found[i]) map[i].chart = 1;
    free(found);
  }
}

static uint8_t encode(float x) {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  x = x <= 0.0031308f ? x * 12.92f : 1.055f * powf(x, 1 / 2.4f) - 0.055f;
  return (uint8_t)(x * 255 + 0.5f);
}

static void need(size_t got, size_t want) {
  if (got != want) fprintf(stderr, "scene file is cut short\n"), exit(1);
}

int main(int argc, char **argv) {
  if (argc != 5) return fprintf(stderr, "bake <scene.bin> <out.ppm> <samples> <white>\n"), 1;
  FILE *f = fopen(argv[1], "rb");
  if (!f) return perror(argv[1]), 1;
  uint32_t head[4];
  need(fread(head, 4, 4, f), 4);
  nv = head[0], nt = head[1], size_ = head[2], nareas = head[3];
  need(fread(&sun, 4, 21, f), 21);
  need(fread(&above, 4, 3, f) + fread(&below, 4, 3, f), 6);
  areas = malloc(nareas * sizeof *areas);
  need(fread(areas, sizeof *areas, nareas, f), nareas);
  P = malloc(nv * sizeof *P), N = malloc(nv * sizeof *N), A = malloc(nv * sizeof *A), UV = malloc(nv * 8), I = malloc(nt * 12);
  need(fread(P, 12, nv, f), nv), need(fread(N, 12, nv, f), nv), need(fread(A, 12, nv, f), nv), need(fread(UV, 8, nv, f), nv), need(fread(I, 12, nt, f), nt);
  fclose(f);

  T = malloc(nt * sizeof *T), centroid = malloc(nt * sizeof *centroid), nodes = malloc(2 * nt * sizeof *nodes);
  for (uint32_t t = 0; t < nt; t++) {
    V a = P[I[t * 3]], b = P[I[t * 3 + 1]], c = P[I[t * 3 + 2]];
    T[t] = (Tri){a, sub(b, a), sub(c, a), t};
    centroid[t] = mul(add(a, add(b, c)), 1 / 3.0f);
  }
  nodes[0] = (Node){.first = 0, .count = nt};
  split(0);

  uint32_t n = size_ * size_;
  Texel *map = calloc(n, sizeof *map);
  V *light = calloc(n, sizeof *light);
  rasterize(map);
  name_charts(map);
  float white = atof(argv[4]), brightest = 0;
  int final = (int)sqrtf(atoi(argv[3])), sides[] = {2, 2, 3, final};
  V *last = NULL;
  for (int pass = 0; pass < 4; pass++) {
    int side = sides[pass], samples = side * side;
    #pragma omp parallel for schedule(dynamic, 8)
    for (int y = 0; y < (int)size_; y++) for (int x = 0; x < (int)size_; x++) {
      Texel *q = &map[y * size_ + x];
      if (!q->chart) continue;
      Rng s = ((y * size_ + x) * 4 + pass) * 2654435761u + 77;
      V sum = v3(0, 0, 0);
      for (int k = 0; k < samples; k++) sum = add(sum, gather(q->p, q->n, q->g, (k % side + rnd(&s)) / side, (k / side + rnd(&s)) / side, last, &s));
      light[y * size_ + x] = mul(sum, 1.0f / samples);
    }
    denoise(map, light, 3.2f / side + 0.12f);
    if (!last) last = malloc(n * sizeof *last);
    memcpy(last, light, n * sizeof *last);
    fprintf(stderr, "pass %d of 4\n", pass + 1);
  }
  for (uint32_t i = 0; i < n; i++) if (map[i].chart) brightest = fmaxf(brightest, fmaxf(light[i].x, fmaxf(light[i].y, light[i].z)));
  spread(map, light);
  fprintf(stderr, "brightest %.2f of %.2f\n", brightest, white);

  f = fopen(argv[2], "wb");
  if (!f) return perror(argv[2]), 1;
  fprintf(f, "P6\n%u %u\n255\n", size_, size_);
  for (int y = size_ - 1; y >= 0; y--) for (uint32_t x = 0; x < size_; x++) { // v points up, picture rows go down
    V c = light[y * size_ + x];
    uint8_t rgb[3] = {encode(c.x / white), encode(c.y / white), encode(c.z / white)};
    fwrite(rgb, 1, 3, f);
  }
  return fclose(f) ? (perror(argv[2]), 1) : 0;
}
