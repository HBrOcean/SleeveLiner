from pathlib import Path
from PIL import Image, ImageDraw

S = 4
W = 512
img = Image.new("RGBA", (W * S, W * S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

def sc(*v):
    return [int(x * S) for x in v]

# rounded cream background
d.rounded_rectangle(sc(0, 0, W, W), radius=104 * S, fill=(237, 246, 204, 255))

# vinyl behind the sleeve
d.ellipse(sc(206, 176, 446, 416), fill=(168, 226, 140, 255))
d.ellipse(sc(286, 256, 366, 336), fill=(237, 246, 204, 255))
d.ellipse(sc(316, 286, 336, 306), fill=(27, 42, 23, 255))
d.ellipse(sc(210, 180, 442, 412), outline=(27, 42, 23, 255), width=6 * S)

# sleeve in front
d.rounded_rectangle(sc(72, 92, 300, 420), radius=16 * S, fill=(251, 254, 251, 255),
                    outline=(27, 42, 23, 255), width=8 * S)
# sleeve spine
d.line(sc(96, 108, 96, 404), fill=(27, 42, 23, 90), width=3 * S)

img = img.resize((W, W), Image.LANCZOS)
out = Path(__file__).resolve().parent.parent / "build"
out.mkdir(parents=True, exist_ok=True)
img.save(out / "icon.png")
print(out / "icon.png")
