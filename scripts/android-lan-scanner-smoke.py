#!/usr/bin/env python3
"""Android LAN scanner cancellation regression; no network or data writes."""
import argparse
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "es.proyecta.ensayo.preview"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serial", required=True)
    args = parser.parse_args()

    def adb(*command):
        return subprocess.run(["adb", "-s", args.serial, *command], check=True,
                              capture_output=True, text=True, encoding="utf-8", errors="replace").stdout

    def nodes():
        raw = adb("exec-out", "uiautomator", "dump", "/dev/tty")
        start, end = raw.find("<?xml"), raw.find("</hierarchy>")
        if start < 0 or end < 0:
            raise RuntimeError("No se pudo leer el árbol de accesibilidad")
        return list(ET.fromstring(raw[start:end + len("</hierarchy>")]).iter("node"))

    def text(node):
        return node.get("text") or node.get("content-desc") or ""

    def find(label):
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            for node in nodes():
                if text(node) == label:
                    return node
        raise RuntimeError("No se encontró el control: " + label)

    def press(label):
        node = find(label)
        match = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
        if not match:
            raise RuntimeError("Control sin coordenadas: " + label)
        left, top, right, bottom = map(int, match.groups())
        adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))

    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "pm", "grant", PACKAGE, "android.permission.CAMERA")
    adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")
    find("Tus canciones")
    press("Conectar")
    press("Wi-Fi LAN")
    for method in ("button", "back"):
        press("Escanear QR")
        find("Cancelar escáner")
        if method == "button":
            press("Cancelar escáner")
        else:
            adb("shell", "input", "keyevent", "KEYCODE_BACK")
        find("Escanear QR")
        print(f"PASS: escáner cerrado con {method}", flush=True)
    print("PASS: escáner Android y regreso a Conectar", flush=True)


if __name__ == "__main__":
    main()
