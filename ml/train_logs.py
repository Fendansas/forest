#!/usr/bin/env python3
"""Пилотное обучение YOLO на размеченных торцах брёвен."""

import argparse
import json
from pathlib import Path

from ultralytics import YOLO


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default="ml/dataset/dataset.yaml")
    parser.add_argument("--weights", default="yolov8n.pt")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--imgsz", type=int, default=320)
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--patience", type=int, default=10)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--mosaic", type=float, default=1.0)
    parser.add_argument("--lr0", type=float, default=0.01)
    parser.add_argument("--scale", type=float, default=0.5)
    parser.add_argument("--project", default="ml/runs")
    parser.add_argument("--name", default="logs-pilot")
    parser.add_argument("--export", action="store_true", help="Экспортировать модель в ONNX")
    args = parser.parse_args()

    data_path = Path(args.data).resolve()
    dataset_root = data_path.parent
    model = YOLO(args.weights)

    print("Обучение…")
    model.train(
        data=str(data_path),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        workers=args.workers,
        patience=args.patience,
        mosaic=args.mosaic,
        lr0=args.lr0,
        scale=args.scale,
        project=args.project,
        name=args.name,
        exist_ok=True,
        plots=True,
    )

    print("Проверка на отложенных фото…")
    metrics = model.val(
        data=str(data_path),
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=args.project,
        name=f"{args.name}-val",
        exist_ok=True,
    )
    print(metrics)

    val_images = sorted((dataset_root / "images" / "val").glob("*"))
    ground_truths = []
    for image_path in val_images:
        label_path = dataset_root / "labels" / "val" / f"{image_path.stem}.txt"
        count = 0
        if label_path.exists():
            count = len([line for line in label_path.read_text(encoding="utf-8").splitlines() if line.strip()])
        ground_truths.append(count)

    confs = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7]
    sweep = []
    best = None
    for conf in confs:
        predictions = model.predict(
            source=[str(path) for path in val_images],
            conf=conf,
            max_det=500,
            imgsz=args.imgsz,
            device=args.device,
            verbose=False,
        )
        rows = []
        total_abs_error = 0
        for image_path, ground_truth, result in zip(val_images, ground_truths, predictions):
            predicted = len(result.boxes) if result.boxes is not None else 0
            total_abs_error += abs(predicted - ground_truth)
            rows.append(
                {
                    "image": image_path.name,
                    "ground_truth": ground_truth,
                    "predicted": predicted,
                    "diff": predicted - ground_truth,
                }
            )
        mae = total_abs_error / len(rows) if rows else 0
        sweep.append({"conf": conf, "mae": mae, "counts": [row["predicted"] for row in rows]})
        print(f"conf={conf:.1f}: MAE={mae:.1f}, counts={[row['predicted'] for row in rows]}")
        if best is None or mae < best["mae"]:
            best = {"conf": conf, "mae": mae, "rows": rows}

    model.predict(
        source=[str(path) for path in val_images],
        conf=best["conf"],
        max_det=500,
        imgsz=args.imgsz,
        device=args.device,
        save=True,
        project=args.project,
        name=f"{args.name}-pred",
        exist_ok=True,
        verbose=False,
    )

    summary = {
        "images": len(val_images),
        "best_conf": best["conf"],
        "mae": best["mae"],
        "ground_truth": ground_truths,
        "sweep": sweep,
        "results": best["rows"],
    }
    report_path = Path(args.project) / f"{args.name}-report.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Лучший conf={best['conf']:.1f}, средняя ошибка количества: {best['mae']:.1f} бревна на фото")
    print(f"Отчёт: {report_path.resolve()}")

    if args.export:
        print("Экспорт ONNX…")
        onnx_path = model.export(format="onnx", imgsz=args.imgsz, opset=12)
        print(f"ONNX: {onnx_path}")


if __name__ == "__main__":
    main()
