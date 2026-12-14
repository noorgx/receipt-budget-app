"""Writes docs/diagrams/architecture.drawio (9 pages). Run: python scripts/generate_diagrams.py
Export: draw.io -x -f png -p <page, from 1> -o docs/diagrams/<n>.png docs/diagrams/architecture.drawio
"""

import pathlib
from xml.sax.saxutils import escape

OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "diagrams" / "architecture.drawio"

# One color meaning on every page
OURS = "#1971C2"  # built in this repo
EXT = "#E8590C"  # outside systems and people's tools
DATA = "#2B8A3E"  # data stores, queues, caches
INFRA = "#495057"  # hosting, CI, network
RED = "#C92A2A"  # failure path
GREY = "#868E96"
FILL = {OURS: "#E7F5FF", EXT: "#FFF4E6", DATA: "#EBFBEE", INFRA: "#F1F3F5", RED: "#FFF5F5"}

# AWS architecture icon colors (official categories)
AWS_COMPUTE = "#ED7100"
AWS_DB = "#C925D1"
AWS_STORAGE = "#7AA116"
AWS_NET = "#8C4FFF"
AWS_SEC = "#DD344C"
AWS_MGMT = "#E7157B"
AWS_APP = "#E7157B"


class Page:
    def __init__(self, key, name, w=1500, h=900):
        self.key, self.name, self.w, self.h = key, name, w, h
        self.cells, self.n = [], 1

    def id(self):
        self.n += 1
        return f"{self.key}{self.n}"

    def add(self, style, value="", x=0, y=0, w=120, h=60, parent="1", edge=False, src=None, tgt=None, points=None):
        cid = self.id()
        a = f'id="{cid}" value="{escape(value, {chr(34): "&quot;"})}" style="{style}" parent="{parent}"'
        if edge:
            a += ' edge="1"' + (f' source="{src}"' if src else "") + (f' target="{tgt}"' if tgt else "")
            pts = ""
            if points:
                pts = '<Array as="points">' + "".join(f'<mxPoint x="{px}" y="{py}"/>' for px, py in points) + "</Array>"
            geo = f'<mxGeometry relative="1" as="geometry">{pts}</mxGeometry>'
        else:
            a += ' vertex="1"'
            geo = f'<mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/>'
        self.cells.append(f"<mxCell {a}>{geo}</mxCell>")
        return cid

    def title(self, text, sub=""):
        self.add("text;html=1;fontSize=20;fontStyle=1;align=left;verticalAlign=middle;", text, 40, 16, 1000, 32)
        if sub:
            self.add("text;html=1;fontSize=12;fontColor=#495057;align=left;verticalAlign=middle;", sub, 40, 46, 1300, 22)

    def box(self, label, x, y, w, h, color, bold=False, size=12):
        return self.add(
            f"rounded=1;arcSize=8;html=1;whiteSpace=wrap;fillColor={FILL.get(color, '#FFFFFF')};strokeColor={color};"
            f"strokeWidth=1.5;fontSize={size};{'fontStyle=1;' if bold else ''}",
            label, x, y, w, h,
        )

    def db(self, label, x, y, w=120, h=74, color=DATA):
        return self.add(
            f"shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=10;html=1;whiteSpace=wrap;fillColor={FILL[color]};"
            f"strokeColor={color};strokeWidth=1.5;fontSize=11;",
            label, x, y, w, h,
        )

    def queue(self, label, x, y, w=150, h=48):
        return self.add(
            f"shape=mxgraph.basic.layered_rect;dx=8;html=1;whiteSpace=wrap;fillColor={FILL[DATA]};strokeColor={DATA};"
            "strokeWidth=1.5;fontSize=11;",
            label, x, y, w, h,
        )

    def redis(self, label, x, y, size=54):
        # Official Redis logo shape from the draw.io "mscae" / "cisco" set is not stable; use the AWS ElastiCache icon.
        return self.aws("elasticache_for_redis", label, x, y, AWS_DB, size)

    def group(self, label, x, y, w, h, color, dashed=True):
        return self.add(
            f"rounded=1;arcSize=3;html=1;fillColor=none;{'dashed=1;' if dashed else ''}strokeColor={color};strokeWidth=2;"
            f"verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontStyle=1;fontColor={color};fontSize=12;",
            label, x, y, w, h,
        )

    def aws_group(self, kind, label, x, y, w, h, stroke, dashed=False):
        icons = {"cloud": "group_aws_cloud_alt", "region": "group_region", "vpc": "group_vpc2",
                 "public": "group_security_group", "private": "group_security_group", "az": None}
        icon = icons.get(kind)
        style = (
            f"points=[];outlineConnect=0;html=1;whiteSpace=wrap;fontSize=12;fontStyle=1;container=1;collapsible=0;"
            f"recursiveResize=0;shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.{icon};strokeColor={stroke};fillColor=none;"
            f"verticalAlign=top;align=left;spacingLeft=30;fontColor={stroke};{'dashed=1;' if dashed else 'dashed=0;'}"
            if icon else
            f"rounded=0;html=1;fillColor=none;dashed=1;strokeColor={stroke};verticalAlign=top;align=center;fontColor={stroke};fontSize=12;fontStyle=1;"
        )
        return self.add(style, label, x, y, w, h)

    def aws(self, res, label, x, y, color, size=54):
        return self.add(
            f"sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor={color};strokeColor=#ffffff;dashed=0;"
            f"verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=11;fontStyle=0;aspect=fixed;"
            f"shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.{res};labelBackgroundColor=#FFFFFF;",
            label, x, y, size, size,
        )

    def person(self, label, x, y):
        return self.add(
            "shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;outlineConnect=0;fontSize=12;"
            "strokeColor=#343A40;fillColor=#FFFFFF;",
            label, x, y, 30, 56,
        )

    def arrow(self, s, t, label="", color=GREY, dashed=False, points=None, both=False):
        return self.add(
            f"edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;endArrow=block;endFill=1;strokeColor={color};strokeWidth=1.5;"
            f"fontSize=10;labelBackgroundColor=#FFFFFF;{'dashed=1;' if dashed else ''}{'startArrow=block;startFill=1;' if both else ''}",
            label, edge=True, src=s, tgt=t, points=points,
        )

    def line(self, s, t, label=""):
        return self.add(f"endArrow=none;html=1;strokeColor={GREY};fontSize=10;labelBackgroundColor=#FFFFFF;", label, edge=True, src=s, tgt=t)

    def text(self, label, x, y, w=300, h=24, size=11, bold=False, color="#212529", align="left"):
        return self.add(
            f"text;html=1;whiteSpace=wrap;align={align};verticalAlign=middle;fontSize={size};fontColor={color};"
            f"{'fontStyle=1;' if bold else ''}",
            label, x, y, w, h,
        )

    def legend(self, x, y):
        self.text("Legend", x, y, 120, 20, 12, True)
        for i, (c, t) in enumerate([(OURS, "Built in this repo"), (EXT, "Outside system / user tool"),
                                    (DATA, "Data store / queue / cache"), (INFRA, "Hosting / CI / network"),
                                    (RED, "Failure path")]):
            self.add(f"rounded=1;html=1;fillColor={FILL[c]};strokeColor={c};strokeWidth=1.5;", "", x, y + 26 + i * 22, 16, 14)
            self.text(t, x + 24, y + 21 + i * 22, 190, 22, 11)

    def table(self, title, fields, x, y, color=DATA, w=240):
        h = 26 + 16 * len(fields)
        cid = self.add(
            f"swimlane;fontStyle=1;startSize=26;fillColor={FILL.get(color, '#fff')};strokeColor={color};html=1;fontSize=12;",
            title, x, y, w, h,
        )
        self.add("text;html=1;align=left;verticalAlign=top;spacingLeft=6;fontSize=10;whiteSpace=wrap;",
                 "<br>".join(fields), 0, 26, w, h - 26, parent=cid)
        return cid

    def az(self, path, label, x, y, size=50):
        return self.add(
            f"image;aspect=fixed;html=1;points=[];align=center;fontSize=11;image=img/lib/azure2/{path}.svg;"
            "verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=#FFFFFF;",
            label, x, y, size, size,
        )

    def phone(self, label, x, y, color=OURS):
        return self.add(
            f"shape=mxgraph.android.phone2;strokeWidth=2;html=1;fillColor={FILL[color]};strokeColor={color};"
            "verticalLabelPosition=bottom;verticalAlign=top;fontSize=11;whiteSpace=wrap;",
            label, x, y, 50, 90,
        )

    def state(self, label, x, y, color=OURS, w=150, h=50):
        return self.add(
            f"rounded=1;arcSize=30;html=1;whiteSpace=wrap;fillColor={FILL[color]};strokeColor={color};fontSize=11;",
            label, x, y, w, h,
        )

    def dot(self, x, y):
        return self.add("ellipse;html=1;fillColor=#212529;strokeColor=none;", "", x, y, 20, 20)

    def xml(self):
        edges = [c for c in self.cells if 'edge="1"' in c]
        others = [c for c in self.cells if 'edge="1"' not in c]
        body = '<mxCell id="0"/><mxCell id="1" parent="0"/>' + "".join(edges + others)
        return (
            f'<diagram id="{self.key}" name="{escape(self.name)}"><mxGraphModel dx="{self.w}" dy="{self.h}" grid="1" gridSize="10" '
            f'guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="{self.w}" '
            f'pageHeight="{self.h}" math="0" shadow="0"><root>{body}</root></mxGraphModel></diagram>'
        )


pages = []

# ---------- 1. Context ----------
p = Page("ctx", "1 System context", 1400, 760)
p.title("System context (C4 level 1)", "Receipt Budget: scan receipts with a phone, see spending against budgets")
user = p.person("Phone user", 80, 300)
app = p.box("<b>Receipt Budget app</b><br>iOS / Android (Expo)<br>works offline", 260, 280, 210, 90, OURS)
sys_ = p.box("<b>Receipts backend</b><br>API + extraction worker", 600, 280, 230, 90, OURS)
claude = p.box("<b>Claude API</b><br>vision, structured output", 980, 120, 200, 64, EXT)
rc = p.box("<b>RevenueCat</b><br>subscriptions, paywall", 980, 280, 200, 64, EXT)
stores = p.box("<b>App Store / Google Play</b><br>billing", 980, 430, 200, 64, EXT)
eas = p.box("<b>Expo EAS</b><br>builds, OTA updates", 260, 520, 210, 60, EXT)
sentry = p.box("<b>Sentry</b><br>crash reports", 600, 520, 200, 60, EXT)
p.arrow(user, app, "photos, budgets")
p.arrow(app, sys_, "1. HTTPS JSON, multipart")
p.arrow(sys_, claude, "2. image + schema", points=[(715, 152)])
p.arrow(app, rc, "purchase", dashed=True, points=[(365, 230), (1080, 230)])
p.arrow(rc, sys_, "3. webhook (plan)")
p.arrow(rc, stores, "receipts", dashed=True)
p.arrow(eas, app, "JS updates", dashed=True)
p.arrow(app, sentry, "errors", dashed=True, points=[(420, 470), (700, 470)])
p.legend(1180, 560)
pages.append(p)

# ---------- 2. Containers ----------
p = Page("con", "2 Containers", 1600, 860)
p.title("Containers (C4 level 2)", "Numbers follow one receipt from photo to budget view")
p.group("Phone (Expo, React Native)", 40, 90, 420, 600, OURS)
ui = p.box("<b>Screens</b><br>Overview, Scan, Receipts,<br>Budgets (expo-router)", 70, 130, 360, 80, OURS)
uq = p.box("<b>Upload queue</b><br>photo saved first, retried<br>with backoff, parks at quota", 70, 270, 160, 100, OURS)
se = p.box("<b>Sync engine</b><br>push pending, pull cursor,<br>last write wins", 270, 270, 160, 100, OURS)
sq = p.db("SQLite (expo-sqlite)<br>cache + pending changes", 150, 450, 180, 90)
p.group("Backend (one image, two roles)", 520, 90, 680, 600, OURS)
api = p.box("<b>API</b> (Hono, Node 24)<br>auth, quota, rate limit,<br>OpenAPI, problem details", 560, 130, 240, 100, OURS)
rd = p.redis("Valkey: queue,<br>DLQ, rate limits", 853, 153)
wk = p.box("<b>Worker</b> (BullMQ)<br>concurrency + rate limit,<br>retries, DLQ, refunds", 960, 130, 220, 100, OURS)
blob = p.db("<b>Blob storage</b><br>receipt photos", 830, 300, 150, 70)
pg = p.db("<b>PostgreSQL 17</b><br>users, receipts, budgets,<br>usage, webhook events", 560, 430, 200, 100)
claude = p.box("Claude API", 1300, 155, 160, 50, EXT)
rc = p.box("RevenueCat", 1300, 300, 160, 50, EXT)
p.arrow(ui, uq, "1. photo")
p.arrow(uq, api, "2. POST /v1/receipts", points=[(150, 245), (510, 245), (510, 165)])
p.arrow(se, api, "9. sync pull", points=[(490, 320), (490, 205)])
p.arrow(api, blob, "3. photo", points=[(760, 335)])
p.arrow(api, pg, "4. tx: scan +1, insert", points=[(640, 230), (640, 430)])
p.arrow(api, rd, "5. enqueue")
p.arrow(rd, wk, "6. job")
p.arrow(wk, claude, "7. extract")
p.arrow(wk, pg, "8. result, review flags", points=[(1070, 480)])
p.arrow(se, sq, "10. merge", points=[(350, 410), (240, 410)])
p.arrow(sq, ui, "11. overview offline", dashed=True, points=[(55, 495), (55, 170)])
p.arrow(rc, api, "webhook", dashed=True, points=[(1380, 620), (790, 620), (790, 230)])
p.legend(1300, 600)
pages.append(p)

# ---------- 3. Deployment (Azure) ----------
p = Page("dep", "3 Deployment (Azure)", 1660, 980)
p.title("Deployment: Azure West Europe", "Terraform: deploy/terraform. Container Apps in a VNet; Postgres private; storage and Key Vault deny by default")
phone = p.phone("Phones (iOS, Android)", 40, 300)
p.group("Azure subscription, resource group rg-receipts-prod", 150, 80, 1180, 860, "#0078D4", dashed=False)
p.group("VNet 10.60.0.0/16", 180, 120, 820, 560, "#0078D4")
p.group("snet-apps (Container Apps, service endpoints: Storage, Key Vault)", 210, 160, 760, 250, "#5C2D91")
env = p.az("other/Container_App_Environments", "Container Apps environment<br>zone redundant", 240, 300)
api = p.az("other/Worker_Container_App", "api: 1-10 replicas<br>HTTP scaling, /readyz", 450, 200)
wk = p.az("other/Worker_Container_App", "worker: 0-5 replicas<br>KEDA on queue length", 650, 200)
job = p.az("other/Worker_Container_App", "migrate job<br>(manual)", 850, 200)
p.group("snet-db (delegated)", 210, 450, 360, 200, "#5C2D91")
pg = p.az("databases/Azure_Database_PostgreSQL_Server", "PostgreSQL 17 Flexible<br>zone-redundant HA, private", 330, 500)
dns = p.az("networking/DNS_Private_Resolver", "private DNS zone", 470, 500, 40)
redis = p.az("databases/Cache_Redis", "Azure Cache for Redis<br>TLS, noeviction,<br>firewall: apps IP", 700, 500)
st = p.az("storage/Storage_Accounts", "Storage (ZRS)<br>photos, no shared keys,<br>deny by default", 1100, 160)
kv = p.az("security/Key_Vaults", "Key Vault (RBAC)<br>DB, Redis, JWT,<br>Anthropic key", 1100, 330)
acr = p.az("containers/Container_Registries", "Container Registry", 1100, 500)
mi = p.az("identity/Managed_Identities", "user-assigned identity<br>AcrPull, Secrets User,<br>Blob Contributor", 1100, 660)
law = p.az("analytics/Log_Analytics_Workspaces", "Log Analytics", 250, 760)
ai = p.az("devops/Application_Insights", "Application Insights", 450, 760)
mon = p.az("management_governance/Monitor", "Alerts: 5xx, Redis memory,<br>DB CPU, dead extractions", 650, 760)
claude = p.box("Claude API<br>(Anthropic)", 1430, 200, 170, 60, EXT)
rc = p.box("RevenueCat<br>webhooks", 1430, 360, 170, 60, EXT)
p.arrow(phone, api, "1. HTTPS 443 (ingress)", points=[(65, 225)])
p.arrow(api, pg, "2. 5432 TLS", points=[(475, 450), (355, 450)])
p.arrow(api, redis, "3. 6380 TLS", points=[(495, 470), (725, 470)])
p.arrow(api, st, "photo (MI)", points=[(475, 140), (1125, 140)])
p.arrow(wk, claude, "4. HTTPS", points=[(675, 104), (1515, 104)])
p.arrow(wk, redis, "jobs")
p.arrow(rc, api, "webhook", dashed=True, points=[(1515, 432), (520, 432), (520, 260)])
p.arrow(env, kv, "secrets via MI", dashed=True, points=[(265, 395), (1060, 395), (1060, 355)])
p.text("Images are pulled from the registry and logs go to Log Analytics with the same managed identity.", 240, 885, 700, 24, 11)
p.arrow(law, mon, "queries", dashed=True, points=[(275, 860), (675, 860)])
pages.append(p)

# ---------- 4. Data flow ----------
p = Page("flow", "4 Data flow", 1700, 760)
p.title("Data flow: photo to budget", "Money is integer cents end to end; amounts leave the model as printed strings")
cam = p.box("Camera / gallery", 40, 160, 140, 50, EXT)
resize = p.box("Resize 1600 px,<br>JPEG 0.7 (~300 KB)", 220, 150, 150, 70, OURS)
file = p.db("Device file +<br>upload queue", 410, 150, 140, 80)
api = p.box("<b>API</b><br>SHA-256 dedupe,<br>atomic quota", 600, 150, 150, 80, OURS)
blob = p.db("Blob: photo", 600, 300, 150, 70)
usage = p.db("usage (user, month)<br>+1 if under limit", 800, 300, 170, 70)
q = p.queue("extract queue", 800, 170, 150, 48)
wk = p.box("<b>Worker</b>", 1000, 160, 120, 60, OURS)
llm = p.box("Claude: JSON per schema<br>(merchant, lines, tax,<br>total as printed)", 1160, 150, 200, 80, EXT)
val = p.box("<b>parseAmount</b> to cents<br><b>reviewReasons</b>:<br>lines vs total, line math,<br>future date", 1160, 290, 200, 100, OURS)
rec = p.db("receipts row<br>done / needs_review", 1000, 440, 170, 80)
pull = p.box("Sync pull<br>(cursor = updatedAt)", 760, 450, 160, 60, OURS)
lite = p.db("SQLite cache", 560, 450, 130, 70)
ov = p.box("<b>monthOverview</b><br>spend by category,<br>budget pace", 330, 450, 170, 80, OURS)
p.arrow(cam, resize, "1")
p.arrow(resize, file, "2")
p.arrow(file, api, "3. multipart")
p.arrow(api, blob, "4")
p.arrow(api, usage, "5", points=[(780, 230), (780, 335)])
p.arrow(api, q, "6")
p.arrow(q, wk, "7")
p.arrow(wk, llm, "8")
p.arrow(llm, val, "9")
p.arrow(val, rec, "10", points=[(1260, 480)])
p.arrow(rec, pull, "11")
p.arrow(pull, lite, "12")
p.arrow(lite, ov, "13")
p.legend(1450, 520)
pages.append(p)

# ---------- 5. Sequence ----------
p = Page("seq", "5 Sequence", 1600, 1000)
p.title("Sequence: scan, extract, sync, with the failure path", "Happy path above; the red box shows offline, retries, permanent errors and the DLQ")
lanes = [("App", OURS), ("API", OURS), ("Postgres", DATA), ("Valkey queue", DATA), ("Worker", OURS), ("Claude API", EXT)]
xs = {}
for i, (name, color) in enumerate(lanes):
    x = 60 + i * 245
    xs[name] = x + 80
    p.box(f"<b>{name}</b>", x, 80, 160, 40, color)
    cid = p.id()
    p.cells.append(
        f'<mxCell id="{cid}" value="" style="endArrow=none;dashed=1;html=1;strokeColor={GREY};" parent="1" edge="1">'
        f'<mxGeometry relative="1" as="geometry"><mxPoint x="{x + 80}" y="120" as="sourcePoint"/>'
        f'<mxPoint x="{x + 80}" y="980" as="targetPoint"/></mxGeometry></mxCell>'
    )


def m(a, b, y, label, ret=False, color="#212529"):
    style = (f"html=1;endArrow={'open' if ret else 'block'};endFill={0 if ret else 1};strokeColor={color};fontSize=10;"
             f"labelBackgroundColor=#FFFFFF;{'dashed=1;' if ret else ''}")
    cid = p.id()
    p.cells.append(
        f'<mxCell id="{cid}" value="{escape(label)}" style="{style}" parent="1" edge="1"><mxGeometry relative="1" as="geometry">'
        f'<mxPoint x="{xs[a]}" y="{y}" as="sourcePoint"/><mxPoint x="{xs[b]}" y="{y}" as="targetPoint"/></mxGeometry></mxCell>'
    )


m("App", "API", 160, "1. POST /v1/receipts (photo)")
m("API", "Postgres", 190, "2. same SHA-256 for this user? return it (no charge)")
m("API", "Postgres", 220, "3. tx: usage +1 where under limit; insert receipt")
m("API", "Valkey queue", 250, "4. add job (jobId = receipt id)")
m("API", "App", 280, "5. 202 queued", ret=True)
m("Valkey queue", "Worker", 320, "6. job (rate limited, 4 at a time)")
m("Worker", "Postgres", 350, "7. claim: queued -> processing")
m("Worker", "Claude API", 380, "8. image + output schema, effort medium")
m("Claude API", "Worker", 410, "9. JSON (amounts as printed)", ret=True)
m("Worker", "Postgres", 440, "10. cents, review flags, done")
m("App", "API", 480, "11. GET /v1/sync?cursor (poll 3 s -> 15 s)")
m("API", "App", 510, "12. changed receipts and budgets", ret=True)
p.group("Failure path", 40, 550, 1500, 420, RED)
m("App", "API", 590, "a. offline: photo stays on device, retry 2 s ... 5 min", color=RED)
m("API", "App", 620, "b. 402 quota: upload parked until upgrade", ret=True, color=RED)
m("Worker", "Claude API", 670, "c. extract", color=RED)
m("Claude API", "Worker", 700, "d. 429 / 529 / timeout (SDK retried twice)", ret=True, color=RED)
m("Worker", "Valkey queue", 730, "e. RetryableError: backoff 5 s -> 10 min, jittered, 6 tries", color=RED)
m("Claude API", "Worker", 780, "f. 400 / refusal / invalid JSON", ret=True, color=RED)
m("Worker", "Postgres", 810, "g. UnrecoverableError: failed, scan refunded", color=RED)
m("Worker", "Valkey queue", 840, "h. copy to extract-dlq (replay script after a fix)", color=RED)
p.text("Duplicate delivery of a job: the claim (status in queued/processing) fails for a finished receipt, the worker skips it.<br>"
       "Not a receipt: marked failed without retry; the scan stays charged (the model was called).", 80, 880, 1300, 60, 11)
pages.append(p)

# ---------- 6. Use cases ----------
p = Page("use", "6 Use cases", 1400, 820)
p.title("Use cases", "Anonymous account per installation; Pro unlocked through RevenueCat")
p.group("Receipt Budget", 380, 90, 640, 680, OURS, dashed=False)
actors = {"Phone user": (120, 200), "RevenueCat": (1220, 220), "Operator": (1220, 520), "KEDA scaler": (120, 600)}
aid = {k: p.person(k, x, y) for k, (x, y) in actors.items()}


def uc(text, x, y):
    return p.add("ellipse;html=1;whiteSpace=wrap;fillColor=#E7F5FF;strokeColor=#1971C2;fontSize=11;", text, x, y, 230, 46)


cases = [
    ("Scan a receipt (camera or photo)", 420, 120, ["Phone user"]),
    ("See month spend by category", 420, 180, ["Phone user"]),
    ("Set monthly budgets per category", 420, 240, ["Phone user"]),
    ("Check flagged receipts, fix categories", 420, 300, ["Phone user"]),
    ("Use the app offline", 420, 360, ["Phone user"]),
    ("Upgrade to Pro / restore", 420, 420, ["Phone user"]),
    ("Scale workers on queue length", 420, 600, ["KEDA scaler"]),
    ("Send subscription events", 760, 200, ["RevenueCat"]),
    ("Replay dead extractions", 760, 460, ["Operator"]),
    ("Run the extraction eval", 760, 520, ["Operator"]),
    ("Publish an OTA update", 760, 580, ["Operator"]),
    ("Read metrics and alerts", 760, 640, ["Operator"]),
]
for text, x, y, who in cases:
    u = uc(text, x, y)
    for a in who:
        p.line(aid[a], u)
pages.append(p)

# ---------- 7. Modules ----------
p = Page("mod", "7 Modules", 1700, 920)
p.title("Modules (C4 level 4)", "npm workspaces: shared core and contracts; the API is hexagonal (ports and adapters)")


def cls(title, members, x, y, color, w=260):
    h = 30 + 16 * len(members)
    cid = p.add(f"swimlane;fontStyle=1;startSize=26;fillColor={FILL.get(color, '#fff')};strokeColor={color};html=1;fontSize=12;", title, x, y, w, h)
    p.add("text;html=1;align=left;verticalAlign=top;spacingLeft=6;fontSize=10;whiteSpace=wrap;", "<br>".join(members), 0, 26, w, h - 26, parent=cid)
    return cid


p.group("packages/core (pure TS, used by app and API)", 40, 90, 560, 300, DATA)
c1 = cls("money", ["Money (cents + ISO code)", "parseAmount('1.234,56') -> 123456"], 60, 130, DATA, 250)
c2 = cls("receipt", ["reviewReasons(receipt, today)", "spendByCategory()"], 330, 130, DATA, 250)
c3 = cls("budget", ["budgetStatus(limit, spent, day)", "ok | at_risk | over"], 60, 250, DATA, 250)
c4 = cls("sync", ["newer(a, b): updatedAt, device, content", "merge(), clampUpdatedAt()"], 330, 250, DATA, 250)
p.group("packages/contracts (zod)", 40, 420, 560, 140, DATA)
c5 = cls("schemas", ["ModelReceipt (structured output)", "ReceiptDto, BudgetRow, SyncPush/Pull, Problem"], 60, 460, DATA, 520)
p.group("apps/api", 640, 90, 520, 760, OURS)
a1 = cls("ports", ["ReceiptExtractor, ImageStore", "RetryableError, PermanentError"], 660, 130, OURS, 230)
a2 = cls("adapters", ["ClaudeExtractor (fallbacks)", "FakeExtractor", "AzureImageStore, LocalImageStore"], 910, 130, OURS, 230)
a3 = cls("app", ["ReceiptService: upload, quota, complete,", "  failAndRefund", "SyncService, AccountService"], 660, 270, OURS, 480)
a4 = cls("http", ["Hono + zod-openapi routes", "auth, rateLimit, requestId, problem"], 660, 410, OURS, 230)
a5 = cls("queue", ["extract + DLQ, backoffMs()", "startWorker(): limiter, retries"], 910, 410, OURS, 230)
a6 = cls("db", ["drizzle schema, migrations"], 660, 530, OURS, 230)
p.group("apps/mobile", 1200, 90, 460, 760, OURS)
m1 = cls("data", ["LocalStore: SqliteStore, MemoryStore", "Api (zod-parsed)", "SyncEngine, UploadQueue", "monthOverview()"], 1220, 130, OURS, 420)
m2 = cls("app (expo-router)", ["(tabs): index, scan, receipts, budgets", "receipt/[id], paywall, settings"], 1220, 300, OURS, 420)
m3 = cls("lib", ["session (SecureStore), purchases", "telemetry (Sentry), config"], 1220, 420, OURS, 420)
p.arrow(a2, a1, "")
p.arrow(a3, a1, "uses")
p.arrow(a4, a3, "calls")
p.arrow(a5, a3, "calls", points=[(1025, 390)])
p.arrow(m2, m1, "uses")
p.text("Both apps import core and contracts. The API depends on ports only; container.ts picks the adapters from config.", 640, 870, 1000, 30, 11)
p.legend(40, 640)
pages.append(p)

# ---------- 8. ERD ----------
p = Page("erd", "8 ERD", 1500, 760)
p.title("Data model", "Server: PostgreSQL 17 (drizzle). Phone: SQLite documents keyed by id")
users = p.table("users", ["<b>id</b> uuid v7", "plan: free | pro", "plan_expires_at", "created_at"], 40, 100)
dev = p.table("devices", ["<b>installation_id</b>", "<i>user_id</i>", "platform"], 40, 300)
rec = p.table("receipts", ["<b>id</b> uuid v7", "<i>user_id</i>", "image_sha256 (unique per user)", "image_key, status", "merchant, purchased_on, currency", "tax_minor, total_minor", "lines jsonb, review_reasons jsonb", "model, input/output tokens", "attempts, deleted, updated_at (ms)"], 340, 100, w=280)
bud = p.table("budgets", ["<b>id</b> (client uuid)", "<i>user_id</i>", "category, limit_minor, currency", "device_id, deleted", "updated_at (ms, clamped)"], 680, 100, w=260)
use = p.table("usage", ["<b>user_id, period</b> (YYYY-MM)", "scans"], 680, 320, w=260)
wh = p.table("webhook_events", ["<b>id</b> (RevenueCat event id)", "type, received_at"], 340, 420, w=280)
p.group("Phone (expo-sqlite)", 1000, 90, 440, 320, OURS)
meta = p.table("meta", ["<b>key</b>", "value (sync.cursor)"], 1030, 130, OURS, w=180)
docs = p.table("docs", ["<b>kind, id</b>", "body (JSON)", "sort", "kinds: budget, receipt,", "pending_budget, pending_edit, upload"], 1230, 130, OURS, w=190)
for a, b in [(dev, users), (rec, users), (bud, users), (use, users)]:
    p.add(f"edgeStyle=entityRelationEdgeStyle;html=1;endArrow=ERmandOne;startArrow=ERmany;strokeColor={GREY};", edge=True, src=a, tgt=b)
pages.append(p)

# ---------- 9. States ----------
p = Page("st", "9 State machines", 1500, 780)
p.title("State machines", "Receipt on the server (top); upload on the phone (bottom)")
s0 = p.dot(40, 205)
q = p.state("queued", 100, 190)
pr = p.state("processing<br>(attempts +1)", 320, 190)
dn = p.state("done", 580, 110, DATA)
nr = p.state("needs_review<br>(user can fix)", 580, 270, EXT)
fl = p.state("failed<br>scan refunded*", 860, 190, RED)
p.arrow(s0, q, "")
p.text("upload<br>(charged)", 20, 140, 90, 40, 10)
p.arrow(q, pr, "worker claims")
p.arrow(pr, dn, "adds up", points=[(395, 135)])
p.arrow(pr, nr, "flags", points=[(395, 295)])
p.arrow(pr, q, "retryable error,<br>backoff", dashed=True, points=[(395, 260), (175, 260)])
p.arrow(pr, fl, "", color=RED)
p.text("permanent error, last try,<br>or not a receipt", 700, 160, 170, 36, 10, color=RED)
p.arrow(nr, dn, "")
p.text("user edit synced", 665, 240, 110, 20, 10)
p.arrow(fl, q, "DLQ replay", dashed=True, points=[(935, 90), (175, 90)])
p.text("* not refunded for 'not a receipt': the model was called.", 860, 260, 300, 30, 10)
u0 = p.dot(40, 535)
sv = p.state("saved on device", 100, 520)
up = p.state("uploading", 320, 520)
ac = p.state("accepted<br>(removed from queue)", 580, 440, DATA)
wt = p.state("waiting retry<br>2 s ... 5 min", 580, 600, EXT)
pk = p.state("parked<br>(quota reached)", 860, 520, INFRA)
p.arrow(u0, sv)
p.arrow(sv, up, "online, due")
p.arrow(up, ac, "202 / 200 duplicate", points=[(395, 465)])
p.arrow(up, wt, "network / 5xx / 429", points=[(395, 625)])
p.arrow(wt, up, "backoff over", dashed=True, points=[(655, 570), (450, 570)])
p.arrow(up, pk, "402", color=RED)
p.arrow(pk, sv, "upgrade: resumeParked", dashed=True, points=[(935, 700), (175, 700)])
p.legend(1200, 440)
pages.append(p)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text('<mxfile host="generate_diagrams.py">' + "".join(pg.xml() for pg in pages) + "</mxfile>\n", encoding="utf-8")
print(f"wrote {OUT} ({len(pages)} pages)")
