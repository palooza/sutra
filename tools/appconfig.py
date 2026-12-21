"""Read app.config.js: the text after "self.APP =" is strict JSON."""
import json, pathlib


def load(root):
    text = (pathlib.Path(root) / 'app.config.js').read_text(encoding='utf-8')
    return json.loads(text.split('\nself.APP =', 1)[1].strip().rstrip(';'))


def dump(cfg, old):
    """The file with its comment lines kept and cfg as the value, one field a line."""
    head = old.split('\nself.APP =', 1)[0]
    rows = ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in cfg.items())
    return f'{head}\nself.APP = {{\n{rows}\n}};\n'
