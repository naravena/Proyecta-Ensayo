#!/usr/bin/env python3
"""Check cold startup on a connected Android device without changing app data."""
import argparse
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

    for number in range(1, 4):
        adb("shell", "am", "force-stop", PACKAGE)
        adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            raw = adb("exec-out", "uiautomator", "dump", "/dev/tty")
            start = raw.find("<?xml")
            end = raw.find("</hierarchy>")
            if start < 0 or end < 0:
                continue
            root = ET.fromstring(raw[start:end + len("</hierarchy>")])
            nodes = list(root.iter("node"))
            if not any(n.get("package") == PACKAGE for n in nodes):
                raise RuntimeError(f"Arranque {number}: la aplicación no está visible")
            texts = [n.get("text", "") for n in nodes]
            if "No se pudo abrir el cancionero" in texts:
                raise RuntimeError(f"Arranque {number}: " + " | ".join(t for t in texts if "store" in t or "cancionero" in t))
            if "Tus canciones" in texts and any("canciones en este dispositivo" in t for t in texts):
                print(f"Arranque {number}: biblioteca visible", flush=True)
                break
        else:
            raise RuntimeError(f"Arranque {number}: biblioteca no visible antes del límite")
    pid = adb("shell", "pidof", PACKAGE).strip()
    print(f"Proceso activo: {pid}; consulta de errores limitada a ese proceso", flush=True)
    print(adb("logcat", "-d", f"--pid={pid}", "-v", "brief", "*:E"), end="")


if __name__ == "__main__":
    main()
