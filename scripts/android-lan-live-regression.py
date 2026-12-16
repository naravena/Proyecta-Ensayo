#!/usr/bin/env python3
"""Android LAN physical acceptance against an explicitly isolated test session."""
import argparse
import re
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = 'es.proyecta.ensayo.preview'

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--serial', required=True)
    args = parser.parse_args()
    base = ['adb', '-s', args.serial]
    counts = {'PASS': 0, 'FAIL': 0, 'BLOCKED': 0}
    evidence = None
    black_enabled = False
    pid = subprocess.run(base + ['shell', 'pidof', PACKAGE], capture_output=True, text=True).stdout.strip()

    def adb(*cmd, binary=False):
        return subprocess.run(base + list(cmd), check=True, capture_output=True,
                              text=not binary, encoding=None if binary else 'utf-8',
                              errors=None if binary else 'replace').stdout

    def snapshot():
        raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        start, end = raw.find('<?xml'), raw.find('</hierarchy>')
        if start < 0 or end < 0:
            raise RuntimeError('No se pudo leer accesibilidad')
        nodes = list(ET.fromstring(raw[start:end + len('</hierarchy>')]).iter('node'))
        if not any(n.get('package') == PACKAGE for n in nodes):
            raise RuntimeError('La aplicación de prueba no está en primer plano')
        return nodes

    def label(n):
        return n.get('text') or n.get('content-desc') or ''

    def wait_label(target, timeout=20):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            for node in snapshot():
                if label(node) == target:
                    return node
        raise RuntimeError('No apareció el control esperado')

    def click(target):
        node = wait_label(target)
        match = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if not match:
            raise RuntimeError('Control sin posición accesible')
        x1, y1, x2, y2 = map(int, match.groups())
        if x1 >= x2 or y1 >= y2:
            raise RuntimeError('Control fuera del área visible')
        adb('shell', 'input', 'tap', str((x1+x2)//2), str((y1+y2)//2))

    def run(name, action):
        nonlocal evidence
        try:
            action()
            counts['PASS'] += 1
            print(f'PASS {name}', flush=True)
        except Exception as error:
            counts['FAIL'] += 1
            evidence = evidence or Path(tempfile.mkdtemp(prefix='proyecta-lan-device-'))
            reason = re.sub(r'https?://\S+', '[URL REDACTADA]', str(error))
            reason = re.sub(r'(?i)\b[0-9a-f]{32,}\b', '[REDACTADO]', reason)
            (evidence / f'fallo-{counts["FAIL"]}.txt').write_text(reason, encoding='utf-8')
            try:
                (evidence / f'fallo-{counts["FAIL"]}.png').write_bytes(adb('exec-out', 'screencap', '-p', binary=True))
            except (OSError, subprocess.SubprocessError):
                pass
            if re.fullmatch(r'\d+', pid):
                try:
                    logs = adb('logcat', '-d', f'--pid={pid}', '-v', 'brief', '*:E')
                    logs = re.sub(r'https?://\S+', '[URL REDACTADA]', logs)
                    logs = re.sub(r'(?i)(key|token|password)\s*[=:]\s*\S+', r'\1=[REDACTADO]', logs)
                    logs = re.sub(r'(?i)\b[0-9a-f]{32,}\b', '[REDACTADO]', logs)
                    (evidence / f'fallo-{counts["FAIL"]}.log').write_text(logs, encoding='utf-8')
                except (OSError, subprocess.SubprocessError):
                    pass
            print(f'FAIL {name}: {type(error).__name__} (evidencia privada: {evidence})', flush=True)
            raise

    try:
        run('abrir Visor', lambda: click('Visor'))
        run('visor conectado', lambda: wait_label('Pantalla limpia'))
        run('selección salida Escenario', lambda: click('Escenario'))
        run('selección salida Principal', lambda: click('Principal'))
        def no_repeated_errors():
            deadline = time.monotonic() + 8
            while time.monotonic() < deadline:
                texts = [label(n) for n in snapshot()]
                if any('No se pudo conectar con Proyecta' in t or 'Conexión interrumpida' in t for t in texts):
                    raise RuntimeError('Conexión inestable')
        run('sondeos LAN sin fallo observado', no_repeated_errors)
        run('abrir Control', lambda: click('Control'))
        texts = [label(n) for n in snapshot()]
        if 'Sesión en modo solo lectura' in texts:
            counts['PASS'] += 1
            print('PASS rol Escenario: control solo lectura', flush=True)
            counts['BLOCKED'] += 1
            print('BLOCKED órdenes de control: se necesita QR de Control', flush=True)
        else:
            run('activar pantalla negra', lambda: click('Pantalla negra'))
            black_enabled = True
            run('confirmar pantalla negra', lambda: wait_label('Restaurar imagen'))
            run('restaurar imagen', lambda: click('Restaurar imagen'))
            black_enabled = False
            run('confirmar restauración', lambda: wait_label('Pantalla negra'))
    except Exception:
        pass
    finally:
        if black_enabled:
            try:
                click('Restaurar imagen')
            except Exception:
                counts['FAIL'] += 1
                print('FAIL restauración de seguridad de la imagen', flush=True)
    print(f'Resumen: {counts["PASS"]} PASS, {counts["FAIL"]} FAIL, {counts["BLOCKED"]} BLOCKED', flush=True)
    return 1 if counts['FAIL'] else (2 if counts['BLOCKED'] else 0)

if __name__ == '__main__':
    raise SystemExit(main())
