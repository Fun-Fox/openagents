"""Small display frames; agent captures retain their original resolution."""
from io import BytesIO
from PIL import Image

SD_SIZE = (854, 480)
HD_QUALITY = 85


def standard_browser_frame(data: bytes) -> bytes:
    """Fit inside 480p without stretching, cropping, or upscaling."""
    with Image.open(BytesIO(data)) as source:
        frame = source.convert('RGB')
        frame.thumbnail(SD_SIZE, Image.Resampling.LANCZOS)
        output = BytesIO()
        frame.save(output, format='JPEG', quality=75, optimize=True)
        return output.getvalue()


def high_quality_frame(data: bytes) -> bytes:
    """The full-size frame for the panel someone is actually looking at.

    Thumbnails fit 480p, which is far smaller than the panel: the page is then
    shown at its downscaled size with black margins and small text. This keeps
    the resolution and only re-encodes to JPEG, because a PNG of a whole page
    is heavy to poll every two seconds.
    """
    with Image.open(BytesIO(data)) as source:
        frame = source.convert('RGB')
        output = BytesIO()
        frame.save(output, format='JPEG', quality=HD_QUALITY, optimize=True)
        return output.getvalue()
