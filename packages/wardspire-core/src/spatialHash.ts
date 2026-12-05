/** A point index on the X/Z plane. Rebuild after indexed points move. */
export class SpatialHashGrid<T extends { x: number; z: number }> {
  private readonly rows = new Map<number, Map<number, T[]>>();
  private readonly rowPool: Map<number, T[]>[] = [];
  private readonly bucketPool: T[][] = [];
  private minX = Infinity;
  private maxX = -Infinity;
  private minZ = Infinity;
  private maxZ = -Infinity;

  constructor(private readonly cellSize: number) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('Invalid spatial grid cell size');
  }

  clear(): void {
    for (const row of this.rows.values()) {
      for (const bucket of row.values()) {
        bucket.length = 0;
        this.bucketPool.push(bucket);
      }
      row.clear();
      this.rowPool.push(row);
    }
    this.rows.clear();
    this.minX = this.minZ = Infinity;
    this.maxX = this.maxZ = -Infinity;
  }

  /** Returns the number of points already occupying the inserted point's cell. */
  insert(item: T): number {
    const x = Math.floor(item.x / this.cellSize);
    const z = Math.floor(item.z / this.cellSize);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z)) return 0;
    let row = this.rows.get(x);
    if (!row) {
      row = this.rowPool.pop() ?? new Map();
      this.rows.set(x, row);
    }
    let bucket = row.get(z);
    if (!bucket) {
      bucket = this.bucketPool.pop() ?? [];
      row.set(z, bucket);
    }
    bucket.push(item);
    this.minX = Math.min(x, this.minX);
    this.maxX = Math.max(x, this.maxX);
    this.minZ = Math.min(z, this.minZ);
    this.maxZ = Math.max(z, this.maxZ);
    return bucket.length - 1;
  }

  /** Replaces the contents of out, if supplied. The boundary is inclusive. */
  queryRadius(x: number, z: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    this.visit(x, z, radius, item => { out.push(item); });
    return out;
  }

  findNearest(x: number, z: number, maxRadius: number, predicate?: (item: T) => boolean): T | undefined {
    let nearest: T | undefined;
    let best = maxRadius * maxRadius;
    this.visit(x, z, maxRadius, (item, distance) => {
      if ((distance < best || !nearest) && (!predicate || predicate(item))) {
        nearest = item;
        best = distance;
      }
    });
    return nearest;
  }

  private visit(x: number, z: number, radius: number, visitItem: (item: T, distance: number) => void): void {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !(radius >= 0)) return;
    const minX = Math.max(this.minX, Math.floor((x - radius) / this.cellSize));
    const maxX = Math.min(this.maxX, Math.floor((x + radius) / this.cellSize));
    const minZ = Math.max(this.minZ, Math.floor((z - radius) / this.cellSize));
    const maxZ = Math.min(this.maxZ, Math.floor((z + radius) / this.cellSize));
    const radiusSquared = radius * radius;
    const visitBucket = (bucket: T[]) => {
      for (const item of bucket) {
        const dx = item.x - x;
        const dz = item.z - z;
        const distance = dx * dx + dz * dz;
        if (distance <= radiusSquared) visitItem(item, distance);
      }
    };
    const visitRow = (row: Map<number, T[]>) => {
      if (maxZ - minZ >= row.size) {
        for (const [cell, bucket] of row) if (cell >= minZ && cell <= maxZ) visitBucket(bucket);
      } else {
        for (let cell = minZ; cell <= maxZ; cell++) {
          const bucket = row.get(cell);
          if (bucket) visitBucket(bucket);
        }
      }
    };
    if (maxX - minX >= this.rows.size) {
      for (const [cell, row] of this.rows) if (cell >= minX && cell <= maxX) visitRow(row);
    } else {
      for (let cell = minX; cell <= maxX; cell++) {
        const row = this.rows.get(cell);
        if (row) visitRow(row);
      }
    }
  }
}
