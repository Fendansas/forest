#!/usr/bin/env python3
"""Подсчёт торцов брёвен через тепловую карту центров (U-Net, stride 4)."""

import argparse
import base64
import hashlib
import io
import json
import math
import random
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image, ImageEnhance, ImageFilter
from scipy import ndimage
from torch.utils.data import DataLoader, Dataset

STRIDE = 4


def decode_data_url(data_url: str) -> bytes:
    match = re.match(r"data:([^;]+);base64,(.*)", data_url, re.S)
    if not match:
        raise ValueError("Ожидался data URL с base64-изображением")
    return base64.b64decode(match.group(2))


@dataclass
class Photo:
    name: str
    image: Image.Image
    points: list[tuple[float, float]]
    diameters: list[float]
    is_highres: bool


def local_diameters(points: list[tuple[float, float]]) -> list[float]:
    result = []
    for index, (x, y) in enumerate(points):
        distances = sorted(
            math.hypot(x - ox, y - oy)
            for other, (ox, oy) in enumerate(points)
            if other != index
        )
        result.append(statistics_median(distances[:3]))
    return result


def statistics_median(values: list[float]) -> float:
    if not values:
        return 0.0
    values = sorted(values)
    middle = len(values) // 2
    if len(values) % 2:
        return values[middle]
    return (values[middle - 1] + values[middle]) / 2


def load_photos(path: str) -> list[Photo]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    photos: list[Photo] = []
    seen: set[str] = set()
    for item in data.get("items", []):
        markers = item.get("markers") or []
        photo = item.get("photo")
        if not markers or not photo:
            continue
        raw = decode_data_url(photo)
        digest = hashlib.md5(raw).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        image = Image.open(io.BytesIO(raw)).convert("RGB")
        width, height = image.size
        points = [
            (float(marker.get("x", 0)) * width, float(marker.get("y", 0)) * height)
            for marker in markers
            if 0 <= float(marker.get("x", -1)) <= 1 and 0 <= float(marker.get("y", -1)) <= 1
        ]
        if not points:
            continue
        photos.append(
            Photo(
                name=f"photo_{item.get('id', len(photos)):03d}.jpg",
                image=image,
                points=points,
                diameters=local_diameters(points),
                is_highres=max(width, height) >= 1000,
            )
        )
    return photos


def split_photos(photos: list[Photo], seed: int, val_ratio: float = 0.18) -> tuple[list[Photo], list[Photo]]:
    rnd = random.Random(seed)
    old = [photo for photo in photos if not photo.is_highres]
    new = [photo for photo in photos if photo.is_highres]
    val_count = max(2, round(len(photos) * val_ratio))
    val_count = min(val_count, len(photos) - 2)
    old_val = min(len(old), round(val_count * len(old) / max(1, len(photos))))
    new_val = min(len(new), val_count - old_val)
    old_train = list(old)
    new_train = list(new)
    rnd.shuffle(old_train)
    rnd.shuffle(new_train)
    val = old_train[:old_val] + new_train[:new_val]
    train = old_train[old_val:] + new_train[new_val:]
    return train, val


class CropDataset(Dataset):
    def __init__(self, photos: list[Photo], crop: int, per_photo: int, seed: int):
        self.photos = photos
        self.crop = crop
        self.per_photo = per_photo
        self.seed = seed

    def __len__(self) -> int:
        return len(self.photos) * self.per_photo

    def __getitem__(self, index: int) -> tuple[torch.Tensor, torch.Tensor]:
        photo = self.photos[index % len(self.photos)]
        rnd = random.Random((self.seed + index) * 7919)
        image = photo.image
        width, height = image.size
        base_scale = max(1.0, self.crop / min(width, height))
        scale = base_scale * math.exp(rnd.uniform(math.log(0.75), math.log(1.35)))
        new_width = max(1, round(width * scale))
        new_height = max(1, round(height * scale))
        image = image.resize((new_width, new_height), Image.BILINEAR)

        canvas_width = max(new_width, self.crop)
        canvas_height = max(new_height, self.crop)
        background = image.resize((1, 1), Image.BILINEAR).getpixel((0, 0))
        canvas = Image.new("RGB", (canvas_width, canvas_height), background)
        offset_x = rnd.randint(0, canvas_width - new_width)
        offset_y = rnd.randint(0, canvas_height - new_height)
        canvas.paste(image, (offset_x, offset_y))

        crop_x = rnd.randint(0, canvas_width - self.crop)
        crop_y = rnd.randint(0, canvas_height - self.crop)
        patch = canvas.crop((crop_x, crop_y, crop_x + self.crop, crop_y + self.crop))

        points = [
            (x * scale + offset_x - crop_x, y * scale + offset_y - crop_y, d * scale)
            for (x, y), d in zip(photo.points, photo.diameters)
        ]

        if rnd.random() < 0.5:
            patch = patch.transpose(Image.FLIP_LEFT_RIGHT)
            points = [(self.crop - x, y, d) for x, y, d in points]
        if rnd.random() < 0.5:
            patch = patch.transpose(Image.FLIP_TOP_BOTTOM)
            points = [(x, self.crop - y, d) for x, y, d in points]

        if rnd.random() < 0.7:
            patch = ImageEnhance.Brightness(patch).enhance(rnd.uniform(0.78, 1.22))
        if rnd.random() < 0.7:
            patch = ImageEnhance.Contrast(patch).enhance(rnd.uniform(0.82, 1.2))
        if rnd.random() < 0.5:
            patch = ImageEnhance.Color(patch).enhance(rnd.uniform(0.8, 1.2))
        if rnd.random() < 0.2:
            patch = patch.filter(ImageFilter.GaussianBlur(rnd.uniform(0.4, 1.4)))

        array = np.asarray(patch, dtype=np.float32) / 255.0
        if rnd.random() < 0.2:
            noise = np.random.default_rng(rnd.randrange(1 << 30)).normal(0, 0.02, array.shape)
            array = np.clip(array + noise, 0, 1).astype(np.float32)

        target = np.zeros((self.crop // STRIDE, self.crop // STRIDE), dtype=np.float32)
        for x, y, diameter in points:
            if not (0 <= x < self.crop and 0 <= y < self.crop):
                continue
            sigma_px = max(3.0, min(0.3 * diameter, 48.0))
            sigma = sigma_px / STRIDE
            cx = x / STRIDE
            cy = y / STRIDE
            radius = int(3 * sigma + 1)
            left = max(0, int(cx) - radius)
            right = min(target.shape[1], int(cx) + radius + 1)
            top = max(0, int(cy) - radius)
            bottom = min(target.shape[0], int(cy) + radius + 1)
            if left >= right or top >= bottom:
                continue
            xs = np.arange(left, right, dtype=np.float32) + 0.5
            ys = np.arange(top, bottom, dtype=np.float32) + 0.5
            gaussian = np.exp(
                -((xs[None, :] - cx) ** 2 + (ys[:, None] - cy) ** 2) / (2 * sigma * sigma)
            )
            np.maximum(target[top:bottom, left:right], gaussian, out=target[top:bottom, left:right])

        tensor = torch.from_numpy(array.transpose(2, 0, 1).copy())
        return tensor, torch.from_numpy(target)[None, :, :]


class ConvBlock(nn.Module):
    def __init__(self, in_channels: int, out_channels: int):
        super().__init__()
        self.block = nn.Sequential(
            nn.Conv2d(in_channels, out_channels, 3, padding=1, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.SiLU(inplace=True),
            nn.Conv2d(out_channels, out_channels, 3, padding=1, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.SiLU(inplace=True),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.block(x)


class HeatUNet(nn.Module):
    def __init__(self, base: int = 24):
        super().__init__()
        self.enc1 = ConvBlock(3, base)
        self.enc2 = ConvBlock(base, base * 2)
        self.enc3 = ConvBlock(base * 2, base * 4)
        self.enc4 = ConvBlock(base * 4, base * 8)
        self.pool = nn.MaxPool2d(2)
        self.up3 = nn.ConvTranspose2d(base * 8, base * 4, 2, stride=2)
        self.dec3 = ConvBlock(base * 8, base * 4)
        self.head = nn.Conv2d(base * 4, 1, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        e1 = self.enc1(x)
        e2 = self.enc2(self.pool(e1))
        e3 = self.enc3(self.pool(e2))
        e4 = self.enc4(self.pool(e3))
        d3 = self.up3(e4)
        if d3.shape[-2:] != e3.shape[-2:]:
            d3 = F.interpolate(d3, size=e3.shape[-2:], mode="bilinear", align_corners=False)
        d3 = self.dec3(torch.cat([d3, e3], dim=1))
        return self.head(d3)


def heat_loss(logits: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    probability = torch.sigmoid(logits)
    weight = (1 - probability).pow(2) * target + probability.pow(2) * (1 - target)
    bce = F.binary_cross_entropy_with_logits(logits, target, reduction="none")
    return (weight * bce).mean()


def tile_positions(size: int, tile: int, stride: int) -> list[int]:
    if size <= tile:
        return [0]
    positions = list(range(0, size - tile + 1, stride))
    if positions[-1] != size - tile:
        positions.append(size - tile)
    return positions


@torch.no_grad()
def photo_heatmap(
    model: HeatUNet,
    image: Image.Image,
    tile: int = 512,
    stride: int = 384,
    batch: int = 4,
) -> tuple[np.ndarray, float]:
    model.eval()
    width, height = image.size
    # При обучении маленькие фото увеличиваются до размера фрагмента.
    # На проверке делаем то же самое, иначе масштаб брёвен не совпадает.
    base_scale = max(1.0, tile / min(width, height))
    if base_scale > 1.0:
        image = image.resize((round(width * base_scale), round(height * base_scale)), Image.BILINEAR)
        width, height = image.size
    heat = np.zeros((math.ceil(height / STRIDE), math.ceil(width / STRIDE)), dtype=np.float32)
    tiles = []
    positions = []
    for y in tile_positions(height, tile, stride):
        for x in tile_positions(width, tile, stride):
            patch = image.crop((x, y, x + tile, y + tile))
            if patch.size != (tile, tile):
                padded = Image.new("RGB", (tile, tile), (0, 0, 0))
                padded.paste(patch, (0, 0))
                patch = padded
            tiles.append(np.asarray(patch, dtype=np.float32) / 255.0)
            positions.append((x, y))
    for start in range(0, len(tiles), batch):
        chunk = torch.from_numpy(np.stack(tiles[start : start + batch]).transpose(0, 3, 1, 2).copy())
        logits = model(chunk)
        probabilities = torch.sigmoid(logits)[:, 0].cpu().numpy()
        for index, probability in enumerate(probabilities):
            x, y = positions[start + index]
            hx = x // STRIDE
            hy = y // STRIDE
            h = min(probability.shape[0], heat.shape[0] - hy)
            w = min(probability.shape[1], heat.shape[1] - hx)
            if h > 0 and w > 0:
                np.maximum(heat[hy : hy + h, hx : hx + w], probability[:h, :w], out=heat[hy : hy + h, hx : hx + w])
    return heat, base_scale


def adaptive_min_distance(candidates: list[tuple[float, float, float]]) -> float:
    """Оценивает диаметр бревна по расстоянию между соседними пиками."""
    sample = candidates[:250]
    if len(sample) < 2:
        return 8.0
    nearest = []
    for index, (x, y, _) in enumerate(sample):
        best = float("inf")
        for other, (ox, oy, _) in enumerate(sample):
            if other == index:
                continue
            distance = (x - ox) ** 2 + (y - oy) ** 2
            if distance < best:
                best = distance
        nearest.append(math.sqrt(best))
    nearest.sort()
    median = nearest[len(nearest) // 2]
    return max(8.0, min(40.0, 0.6 * median))


def peak_points(
    heat: np.ndarray,
    conf: float,
    scale: float = 1.0,
    min_distance: float | None = None,
) -> list[tuple[float, float, float]]:
    tensor = torch.from_numpy(heat)[None, None]
    pooled = F.max_pool2d(tensor, 3, stride=1, padding=1)[0, 0].numpy()
    ys, xs = np.nonzero((heat == pooled) & (heat > conf))
    if len(xs) == 0:
        return []
    scores = heat[ys, xs]
    # Ограничиваем число кандидатов, чтобы NMS не зависал на «плоской» карте.
    order = np.argsort(-scores)[:3000]
    raw = [
        (float(xs[index] * STRIDE + STRIDE / 2), float(ys[index] * STRIDE + STRIDE / 2), float(scores[index]))
        for index in order
    ]
    if min_distance is None:
        min_distance = adaptive_min_distance(raw)
    kept_raw: list[tuple[float, float, float]] = []
    cell = max(1.0, min_distance)
    grid: dict[tuple[int, int], list[tuple[float, float, float]]] = {}
    min_sq = min_distance * min_distance
    for x, y, score in raw:
        gx = int(x // cell)
        gy = int(y // cell)
        duplicate = False
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for kx, ky, _ in grid.get((gx + dx, gy + dy), ()):
                    if (x - kx) ** 2 + (y - ky) ** 2 < min_sq:
                        duplicate = True
                        break
                if duplicate:
                    break
            if duplicate:
                break
        if duplicate:
            continue
        point = (x, y, score)
        kept_raw.append(point)
        grid.setdefault((gx, gy), []).append(point)
    return [(x / scale, y / scale, score) for x, y, score in kept_raw]


def component_points(
    heat: np.ndarray,
    conf: float,
    scale: float = 1.0,
    min_area: int = 3,
) -> list[tuple[float, float, float]]:
    """Один связный участок выше порога = одно бревно."""
    mask = heat > conf
    labels, count = ndimage.label(mask)
    if count == 0:
        return []
    points = []
    for index in range(1, count + 1):
        component = labels == index
        area = int(component.sum())
        if area < min_area:
            continue
        ys, xs = np.nonzero(component)
        score = float(heat[ys, xs].max())
        points.append(
            (
                float(xs.mean() * STRIDE + STRIDE / 2) / scale,
                float(ys.mean() * STRIDE + STRIDE / 2) / scale,
                score,
            )
        )
    points.sort(key=lambda item: -item[2])
    return points


def evaluate(
    model: HeatUNet,
    photos: list[Photo],
    confs: list[float],
    output_dir: Path | None = None,
    tile: int = 512,
    areas: tuple[int, ...] = (3, 10, 15, 20),
) -> dict:
    heats = [photo_heatmap(model, photo.image, tile=tile) for photo in photos]
    sweep = []
    for conf in confs:
        for area in areas:
            rows = []
            for photo, (heat, scale) in zip(photos, heats):
                points = component_points(heat, conf, scale=scale, min_area=area)
                rows.append(
                    {
                        "name": photo.name,
                        "ground_truth": len(photo.points),
                        "predicted": len(points),
                        "diff": len(points) - len(photo.points),
                    }
                )
            mae = sum(abs(row["diff"]) for row in rows) / max(1, len(rows))
            relative = sum(abs(row["diff"]) / max(1, row["ground_truth"]) for row in rows) / max(1, len(rows))
            sweep.append(
                {"conf": conf, "min_area": area, "mae": mae, "relative": relative, "rows": rows}
            )

    best = min(sweep, key=lambda item: item["relative"])
    if output_dir is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        for photo, (heat, scale) in zip(photos, heats):
            points = component_points(heat, best["conf"], scale=scale, min_area=best["min_area"])
            preview = photo.image.copy()
            from PIL import ImageDraw

            draw = ImageDraw.Draw(preview)
            radius = max(4, int(0.12 * min(photo.image.size)))
            for x, y, score in points:
                draw.ellipse((x - radius, y - radius, x + radius, y + radius), outline=(255, 60, 0), width=max(2, radius // 4))
            preview.thumbnail((900, 900))
            preview.save(output_dir / f"pred-{photo.name}", quality=88)
    return {"best": best, "sweep": sweep}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", help="JSON, выгруженный из приложения")
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--crop", type=int, default=448)
    parser.add_argument("--base", type=int, default=16)
    parser.add_argument("--weights", default="", help="Стартовые веса для дообучения")
    parser.add_argument("--batch", type=int, default=6)
    parser.add_argument("--per-photo", type=int, default=8)
    parser.add_argument("--lr", type=float, default=0.001)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--val-every", type=int, default=10)
    parser.add_argument("--project", default="ml/heatmap-runs")
    parser.add_argument("--name", default="run1")
    args = parser.parse_args()

    torch.set_num_threads(max(1, min(8, torch.get_num_threads())))
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)

    photos = load_photos(args.dataset)
    if len(photos) < 6:
        raise SystemExit("Слишком мало фото для обучения.")
    train_photos, val_photos = split_photos(photos, args.seed)
    print(f"Фото: {len(photos)} (обучающих {len(train_photos)}, проверочных {len(val_photos)})")
    print("Проверочные:", ", ".join(f"{p.name} ({len(p.points)})" for p in val_photos))

    dataset = CropDataset(train_photos, crop=args.crop, per_photo=args.per_photo, seed=args.seed)
    loader = DataLoader(
        dataset,
        batch_size=args.batch,
        shuffle=True,
        num_workers=args.workers,
        pin_memory=False,
        drop_last=True,
        persistent_workers=args.workers > 0,
    )

    model = HeatUNet(base=args.base)
    if args.weights:
        model.load_state_dict(torch.load(args.weights, map_location="cpu"))
        print(f"Загружены веса: {args.weights}")
    print(f"Параметров: {sum(parameter.numel() for parameter in model.parameters()) / 1e6:.2f} млн")
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)

    output_dir = Path(args.project) / args.name
    output_dir.mkdir(parents=True, exist_ok=True)
    best_relative = float("inf")
    best_path = output_dir / "best.pt"

    confs = [round(0.1 + 0.05 * index, 2) for index in range(15)]
    for epoch in range(1, args.epochs + 1):
        model.train()
        total_loss = 0.0
        batches = 0
        for images, targets in loader:
            optimizer.zero_grad(set_to_none=True)
            logits = model(images)
            loss = heat_loss(logits, targets)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total_loss += loss.detach().item()
            batches += 1
        scheduler.step()
        average_loss = total_loss / max(1, batches)

        if epoch % args.val_every == 0 or epoch == args.epochs:
            result = evaluate(model, val_photos, confs, tile=args.crop)
            best = result["best"]
            print(
                f"эпоха {epoch:3d}  loss {average_loss:.4f}  "
                f"conf {best['conf']:.2f} area {best['min_area']:2d}  MAE {best['mae']:.1f}  "
                f"ошибка {best['relative'] * 100:.1f}%"
            )
            for row in best["rows"]:
                print(
                    f"   {row['name']}: размечено {row['ground_truth']:3d}, "
                    f"найдено {row['predicted']:3d} ({row['diff']:+d})"
                )
            torch.save(model.state_dict(), output_dir / "last.pt")
            if best["relative"] < best_relative:
                best_relative = best["relative"]
                torch.save(model.state_dict(), best_path)
                (output_dir / "report.json").write_text(
                    json.dumps(
                        {
                            "epoch": epoch,
                            "best": best,
                            "sweep": result["sweep"],
                            "train_photos": [p.name for p in train_photos],
                            "val_photos": [p.name for p in val_photos],
                        },
                        ensure_ascii=False,
                        indent=2,
                    ),
                    encoding="utf-8",
                )
        else:
            print(f"эпоха {epoch:3d}  loss {average_loss:.4f}", flush=True)

    print(f"Лучшая относительная ошибка: {best_relative * 100:.1f}%")
    print(f"Модель: {best_path.resolve()}")

    if best_path.exists():
        model.load_state_dict(torch.load(best_path, map_location="cpu"))
        result = evaluate(model, val_photos, confs, output_dir=output_dir / "pred", tile=args.crop)
        print("Итоговая проверка:")
        for row in result["best"]["rows"]:
            print(
                f"   {row['name']}: размечено {row['ground_truth']:3d}, "
                f"найдено {row['predicted']:3d} ({row['diff']:+d})"
            )
        (output_dir / "report-final.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )


if __name__ == "__main__":
    main()
