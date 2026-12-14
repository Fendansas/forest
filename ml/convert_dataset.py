#!/usr/bin/env python3
"""Преобразует выгрузку приложения (фото + точки) в датасет YOLO."""

import argparse
import base64
import hashlib
import io
import json
import math
import random
import re
import statistics
from pathlib import Path

from PIL import Image


def local_sizes(points, width, height, factor, minimum, maximum):
    """Оценивает диаметр бревна по расстоянию до соседних точек."""
    result = []
    for index, (x, y) in enumerate(points):
        distances = sorted(
            math.hypot(x - other_x, y - other_y)
            for other_index, (other_x, other_y) in enumerate(points)
            if other_index != index
        )
        nearest = distances[:3]
        size = factor * statistics.median(nearest) if nearest else 0.0
        size = max(minimum, min(maximum, size))
        result.append(size)
    return result


def decode_data_url(data_url: str) -> bytes:
    match = re.match(r"data:([^;]+);base64,(.*)", data_url, re.S)
    if not match:
        raise ValueError("Ожидался data URL с base64-изображением")
    return base64.b64decode(match.group(2))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input", help="JSON, выгруженный кнопкой «Выгрузить датасет»")
    parser.add_argument("-o", "--output", default="ml/dataset", help="Папка датасета")
    parser.add_argument("--box", type=float, default=0.05, help="Размер рамки вокруг точки, доля меньшей стороны")
    parser.add_argument(
        "--box-mode",
        choices=("fixed", "adaptive"),
        default="adaptive",
        help="fixed — одинаковая рамка; adaptive — рамка по расстоянию до соседних точек",
    )
    parser.add_argument("--box-factor", type=float, default=0.9, help="Множитель диаметра для adaptive-рамки")
    parser.add_argument("--val-split", type=float, default=0.2, help="Доля проверочных фото")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    data = json.loads(Path(args.input).read_text(encoding="utf-8"))
    items = data.get("items", [])
    out = Path(args.output)
    for split in ("train", "val"):
        (out / "images" / split).mkdir(parents=True, exist_ok=True)
        (out / "labels" / split).mkdir(parents=True, exist_ok=True)

    prepared = []
    seen_photos = set()
    duplicates = 0
    for item in items:
        markers = item.get("markers") or []
        photo = item.get("photo")
        if not markers or not photo:
            continue
        try:
            raw = decode_data_url(photo)
            digest = hashlib.md5(raw).hexdigest()
            if digest in seen_photos:
                duplicates += 1
                continue
            seen_photos.add(digest)
            image = Image.open(io.BytesIO(raw)).convert("RGB")
        except Exception as exc:
            print(f"Пропущено фото {item.get('id')}: {exc}")
            continue

        width, height = image.size
        fixed_px = max(8.0, args.box * min(width, height))

        points = []
        for marker in markers:
            x = float(marker.get("x", -1))
            y = float(marker.get("y", -1))
            if 0.0 <= x <= 1.0 and 0.0 <= y <= 1.0:
                points.append((x, y))
        if not points:
            continue

        if args.box_mode == "adaptive":
            sizes = local_sizes(
                [(x * width, y * height) for x, y in points],
                width,
                height,
                factor=args.box_factor,
                minimum=8.0,
                maximum=0.2 * min(width, height),
            )
        else:
            sizes = [fixed_px] * len(points)

        labels = []
        for (x, y), size in zip(points, sizes):
            half_w = size / 2 / width
            half_h = size / 2 / height
            x1 = max(0.0, min(1.0, x - half_w))
            x2 = max(0.0, min(1.0, x + half_w))
            y1 = max(0.0, min(1.0, y - half_h))
            y2 = max(0.0, min(1.0, y + half_h))
            labels.append(
                f"0 {(x1 + x2) / 2:.6f} {(y1 + y2) / 2:.6f} "
                f"{(x2 - x1):.6f} {(y2 - y1):.6f}"
            )

        if not labels:
            continue
        prepared.append((image, labels, item, statistics.median(sizes)))

    if not prepared:
        raise SystemExit("Нет пригодных размеченных фото. Проверьте выгрузку датасета.")

    random.seed(args.seed)
    random.shuffle(prepared)
    val_count = max(1, int(len(prepared) * args.val_split)) if len(prepared) > 1 else 0

    total_markers = 0
    for index, (image, labels, item, box_px) in enumerate(prepared):
        split = "val" if index < val_count else "train"
        filename = f"log_{index:04d}.jpg"
        image.save(out / "images" / split / filename, quality=95)
        (out / "labels" / split / filename.replace(".jpg", ".txt")).write_text(
            "\n".join(labels), encoding="utf-8"
        )
        total_markers += len(labels)

    yaml_text = (
        f"path: {out.resolve()}\n"
        "train: images/train\n"
        "val: images/val\n"
        "names:\n"
        "  0: log\n"
    )
    (out / "dataset.yaml").write_text(yaml_text, encoding="utf-8")

    print(f"Готово: {len(prepared)} фото, {total_markers} точек")
    if duplicates:
        print(f"Пропущено дублей фото: {duplicates}")
    print(f"Проверочных фото: {val_count}, обучающих: {len(prepared) - val_count}")
    print(f"Размер рамки: около {prepared[0][3]:.1f} px")
    print(f"Датасет: {(out / 'dataset.yaml').resolve()}")


if __name__ == "__main__":
    main()
