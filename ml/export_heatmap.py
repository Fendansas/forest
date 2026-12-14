#!/usr/bin/env python3
"""Экспорт обученной тепловой карты в ONNX для приложения."""

import argparse
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
import torch.nn as nn

from train_heatmap import HeatUNet


class ExportModel(nn.Module):
    """Отдаёт уже вероятности, чтобы приложению не нужно было делать sigmoid."""

    def __init__(self, model: HeatUNet):
        super().__init__()
        self.model = model

    def forward(self, image: torch.Tensor) -> torch.Tensor:
        return torch.sigmoid(self.model(image))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights", default="ml/heatmap-runs/logs-heatmap-ft/best.pt")
    parser.add_argument("--output", default="ml/models/log-count-heatmap.onnx")
    parser.add_argument("--size", type=int, default=448)
    args = parser.parse_args()

    model = HeatUNet(base=16)
    model.load_state_dict(torch.load(args.weights, map_location="cpu"))
    model.eval()
    export_model = ExportModel(model).eval()

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    dummy = torch.randn(1, 3, args.size, args.size)
    torch.onnx.export(
        export_model,
        dummy,
        output,
        input_names=["image"],
        output_names=["heatmap"],
        dynamic_axes={"image": {2: "height", 3: "width"}, "heatmap": {2: "height4", 3: "width4"}},
        opset_version=17,
        dynamo=False,
    )
    print(f"ONNX: {output.resolve()} ({output.stat().st_size / 1024 / 1024:.2f} МБ)")

    session = ort.InferenceSession(str(output), providers=["CPUExecutionProvider"])
    for size in (320, 448, 640):
        sample = np.random.rand(1, 3, size, size).astype(np.float32)
        expected = torch.sigmoid(model(torch.from_numpy(sample))).detach().numpy()[0, 0]
        actual = session.run(["heatmap"], {"image": sample})[0][0, 0]
        diff = float(np.abs(expected - actual).max())
        print(f"{size}x{size}: форма {actual.shape}, максимальное расхождение {diff:.6f}")


if __name__ == "__main__":
    main()
