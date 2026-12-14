import re, sys
DEMO = re.compile(r'\.(dict|dlg-live|fm-[\w-]+|force-phone|lp-[\w-]+|mt-jump|nv-[\w-]+|qb-t|qc-phone|rp-[\w-]+|toast-live)\b')

def items(css):
    """Top-level items: ('rule', sel, body) or ('at', prelude, [inner items]) or ('raw', text)."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    out, i, n = [], 0, len(css)
    while i < n:
        j = css.find('{', i)
        if j < 0: break
        pre = css[i:j].strip()
        depth, k = 1, j + 1
        while depth and k < n:
            if css[k] == '{': depth += 1
            elif css[k] == '}': depth -= 1
            k += 1
        body = css[j+1:k-1]
        if pre.startswith('@media') or pre.startswith('@supports'):
            out.append(('at', pre, items(body)))
        elif pre.startswith('@keyframes'):
            out.append(('raw', f'{pre}{{{body}}}'))
        else:
            out.append(('rule', pre, body.strip()))
        i = k
    return out

def classes(sel): return set(re.findall(r'\.([a-zA-Z][\w-]*)', sel))

def design_keep(sel):
    """Keep only selector parts that style vcs-* (states allowed), never demo scaffolding."""
    parts = [p.strip() for p in sel.split(',')]
    keep = [p for p in parts if 'vcs-' in p and not DEMO.search(p)]
    return ', '.join(keep)

def emit(its, keep, indent=''):
    lines = []
    for it in its:
        if it[0] == 'rule':
            sel = keep(it[1])
            if sel: lines.append(f'{indent}{sel}{{{it[2]}}}')
        elif it[0] == 'at':
            inner = emit(it[2], keep, indent + '  ')
            if inner: lines.append(f'{indent}{it[1]}{{\n' + '\n'.join(inner) + f'\n{indent}}}')
        else:
            if 'vcs-' in it[1]: lines.append(indent + it[1])
    return lines

d = open('docs/design-system.html').read()
style = d[d.index('<style>')+7:d.index('</style>')]
root = re.search(r':root\{.*?\n\}', style, re.S).group(0)
d_items = items(style)
design_lines = emit(d_items, design_keep)
design_classes = set()
for l in design_lines: design_classes |= {c for c in classes(l.split('{')[0]) if c.startswith('vcs-')}

cur = open('src/components/vcs/vcs.css').read()
def legacy_keep(sel):
    parts = [p.strip() for p in sel.split(',')]
    keep = [p for p in parts if (v := {c for c in classes(p) if c.startswith('vcs-')}) and not (v & design_classes)]
    return ', '.join(keep)
legacy_lines = emit(items(cur), legacy_keep)
# Raw blocks (keyframes) already present in the design section are not legacy.
legacy_lines = [l for l in legacy_lines if l not in design_lines]
# Retired by the design (2.3: alert-solid dropped) or written explicitly below.
RETIRED = ('vcs-tag--alert-solid', 'vcs-osheet')
legacy_lines = [l for l in legacy_lines if not any(r in l for r in RETIRED)]

out = ['/* VCS design system — generated from docs/design-system.html (the master).',
       ' * Do not hand-edit the DESIGN section: change the design file, then rerun',
       ' * scripts/port-design-css.py. LEGACY holds rules for classes the design does',
       ' * not define yet; they go as each screen is rebuilt. */', '',
       '/* ======================= TOKENS ======================= */',
       root.replace('--font-sans:"IBM Plex Sans Thai"', '--font-sans:var(--font-plex-thai, "IBM Plex Sans Thai")'), '',
       '/* ======================= DESIGN ======================= */'] + design_lines + ['',
       '/* ======================= LEGACY ======================= */',
       '/* Old Sheet container (sheet.tsx) until Overlay lands in phase 6. */',
       '.vcs-osheet{position:fixed;inset:0;z-index:20;display:flex;flex-direction:column;justify-content:flex-end}'] + legacy_lines
open(sys.argv[1], 'w').write('\n'.join(out) + '\n')
print('design rules', len(design_lines), 'legacy rules', len(legacy_lines), 'design classes', len(design_classes), file=sys.stderr)
