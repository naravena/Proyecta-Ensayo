#!/usr/bin/env python3
"""Android/WebView smoke using accessibility focus; requires synthetic demo song."""
import argparse
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "es.proyecta.ensayo.preview"
SONG = "Una luz en el camino"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serial", required=True)
    parser.add_argument("--evidence-dir", required=True, type=Path)
    args = parser.parse_args()
    evidence = args.evidence_dir.resolve()
    repo = Path(__file__).resolve().parents[1]
    if evidence == repo or repo in evidence.parents:
        parser.error("La evidencia debe estar fuera del repositorio")
    evidence.mkdir(parents=True, exist_ok=True)
    base = ["adb", "-s", args.serial]
    step = "inicio"

    def adb(*cmd, binary=False):
        return subprocess.run(base + list(cmd), check=True, capture_output=True,
                              text=not binary, encoding=None if binary else "utf-8",
                              errors=None if binary else "replace").stdout

    def snapshot():
        raw = adb("exec-out", "uiautomator", "dump", "/dev/tty")
        start, end = raw.find("<?xml"), raw.find("</hierarchy>")
        if start < 0 or end < 0:
            raise RuntimeError("No se pudo leer el árbol de accesibilidad")
        nodes = list(ET.fromstring(raw[start:end + len("</hierarchy>")]).iter("node"))
        if not any(n.get("package") == PACKAGE for n in nodes):
            raise RuntimeError("La aplicación no está visible")
        return nodes

    def label(node):
        return node.get("text") or node.get("content-desc") or ""

    def wait_for(predicate, description):
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            nodes = snapshot()
            if any("No se pudo abrir el cancionero" in label(n) for n in nodes):
                raise RuntimeError("El arranque mostró un error")
            if predicate(nodes):
                return nodes
        raise RuntimeError("No se observó: " + description)

    def focus_and_activate(target, prefix=False):
        # A finite traversal of keyboard focus, not a retry of the action.
        for _ in range(40):
            nodes = snapshot()
            focused = next((n for n in nodes if n.get("focused") == "true"), None)
            value = label(focused) if focused is not None else ""
            if value == target or (prefix and value.startswith(target)):
                adb("shell", "input", "keyevent", "KEYCODE_ENTER")
                return
            adb("shell", "input", "keyevent", "KEYCODE_TAB")
        raise RuntimeError("Control no alcanzable por foco: " + target)

    try:
        step = "abrir biblioteca"
        adb("shell", "am", "force-stop", PACKAGE)
        adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")
        nodes = wait_for(lambda ns: any(label(n) == "Tus canciones" for n in ns), step)
        if not any(label(n).startswith(SONG) for n in nodes):
            raise RuntimeError("Falta la canción sintética de ejemplo; créala en la app antes del smoke")
        step = "abrir canción de ejemplo"
        focus_and_activate(SONG, prefix=True)
        wait_for(lambda ns: any(label(n) == "Subir un semitono" for n in ns)
                 and any("Una luz en el" in label(n) and "camino" in label(n) for n in ns), step)
        step = "transportar y conservar original"
        focus_and_activate("Subir un semitono")
        def transposed(ns):
            texts = [label(n) for n in ns]
            return ("C#" in texts and "+1 st" in texts and "C" in texts
                    and any("C#Una luz en el" in t and "camino" in t and "A#m" in t for t in texts))
        wait_for(transposed, step)
        step = "navegar a repertorios"
        focus_and_activate("Repertorios")
        wait_for(lambda ns: any(label(n) == "Tus repertorios" for n in ns), step)
        print("PASS: biblioteca, canción, transporte C a C#, letra/original y repertorios")
    except Exception:
        (evidence / "failed-step.txt").write_text(step + "\n", encoding="utf-8")
        try:
            (evidence / "screen.png").write_bytes(adb("exec-out", "screencap", "-p", binary=True))
            pid = adb("shell", "pidof", PACKAGE).strip()
            if re.fullmatch(r"[0-9]+", pid):
                (evidence / "logcat.txt").write_text(adb("logcat", "-d", f"--pid={pid}", "-v", "brief", "*:E"), encoding="utf-8")
        except (subprocess.CalledProcessError, OSError):
            pass
        raise


if __name__ == "__main__":
    main()
