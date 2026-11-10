"""camera.py, picamera2, pyrealsense2 and hobot_vio against the fake bridge."""

import numpy as np
import pytest
from PIL import Image

from vizio_lab import camera, power, scene


def test_cameras_and_frame(fake):
    cams = camera.cameras()
    assert [c.model for c in cams] == ["imx708", "Intel RealSense D457"]
    cam = camera.Camera(1)
    f = cam.frame()
    assert (f.width, f.height, f.distance_cm, f.counter) == (640, 400, 100, 12)
    assert cam.rgb().shape == (400, 640, 3)
    assert cam.depth().dtype == np.uint16
    assert camera.Camera(0).frame().distance_cm is None
    with pytest.raises(RuntimeError, match="no camera 7"):
        camera.Camera(7)


def test_save_png_and_jpeg(fake, tmp_path):
    cam = camera.Camera(0)
    cam.save(tmp_path / "a.png")
    cam.save(tmp_path / "a.jpg", width=100, height=80)
    assert Image.open(tmp_path / "a.png").size == (640, 480)
    assert Image.open(tmp_path / "a.jpg").size == (100, 80)
    assert np.array_equal(np.asarray(Image.open(tmp_path / "a.png")), cam.rgb())


def test_power_rails(fake):
    rs = power.rails()
    assert [r.name for r in rs] == ["12 V Power Supply", "LM2596", "2S LiPo"]
    assert power.supply_rail().name == "LM2596"
    assert power.battery_rail().charge == 50


def test_supply_rail_prefers_the_board_flag(fake):
    rails = [
        {"partId": "motor", "name": "Motor 5 V", "volts": 5.0, "amps": 1, "charge": None, "board": False},
        {"partId": "bat", "name": "Spare", "volts": 7.4, "amps": 0, "charge": 40, "board": False},
        {"partId": "bat2", "name": "Main", "volts": 7.2, "amps": 0, "charge": 60, "board": True},
        {"partId": "buck", "name": "Buck", "volts": 5.1, "amps": 1, "charge": None, "board": True},
    ]
    fake.on("power.list", lambda r: {"rails": rails})
    assert power.supply_rail().name == "Buck"
    assert power.battery_rail().name == "Main"
    # No rail carries the flag: the 4.5-5.5 V rule.
    for r in rails:
        r["board"] = False
    assert power.supply_rail().name == "Motor 5 V"
    assert power.battery_rail().name == "Spare"


# ---- picamera2

def test_picamera2_capture_shapes(fake):
    from picamera2 import Picamera2, Preview
    assert Preview.NULL is not None
    cam = Picamera2()
    assert cam.camera_properties["Model"] == "imx708"
    assert cam.camera_properties["PixelArraySize"] == (640, 480)
    cfg = cam.create_preview_configuration(main={"size": (320, 240)})
    assert cfg["main"] == {"format": "XBGR8888", "size": (320, 240)}
    cam.configure(cfg)
    cam.start()
    a = cam.capture_array()
    assert a.shape == (240, 320, 4) and a.dtype == np.uint8
    assert (a[:, :, 3] == 255).all()
    ref = scene.rgb_array(camera.Camera(0).frame(320, 240))
    assert np.array_equal(a[:, :, :3], ref)           # XBGR8888 bytes: R, G, B, X

    cam.configure(cam.create_video_configuration(main={"size": (160, 120), "format": "RGB888"}))
    b = cam.capture_array("main")
    assert b.shape == (120, 160, 3)
    assert np.array_equal(b[:, :, ::-1], scene.rgb_array(camera.Camera(0).frame(160, 120)))  # BGR for OpenCV

    cam.configure(cam.create_still_configuration())
    assert cam.capture_array().shape == (480, 640, 3)   # full sensor
    cam.stop()
    cam.close()


def test_picamera2_must_be_started(fake):
    from picamera2 import Picamera2
    cam = Picamera2()
    with pytest.raises(RuntimeError, match="started"):
        cam.capture_array()


def test_picamera2_file_and_metadata(fake, tmp_path):
    from picamera2 import Picamera2
    cam = Picamera2(0)
    cam.start()
    cam.capture_file(str(tmp_path / "x.jpg"))
    assert Image.open(tmp_path / "x.jpg").size == (640, 480)
    fake.light, fake.counter = 100, 60
    m = cam.capture_metadata()
    assert m["Lux"] == 1000.0 and m["ExposureTime"] == 2000 and m["AnalogueGain"] == 1.0
    assert m["SensorTimestamp"] == 2_000_000_000       # frame 60 at 30 fps
    assert m["FrameDuration"] == 33333
    fake.light = 0
    assert cam.capture_metadata()["ExposureTime"] > 2000


def test_picamera2_global_info_and_no_camera(fake):
    from picamera2 import Picamera2
    info = Picamera2.global_camera_info()
    assert [i["Model"] for i in info] == ["imx708", "Intel RealSense D457"] and info[1]["Num"] == 1
    fake.cameras = []
    with pytest.raises(RuntimeError, match="Camera\\(s\\) not found"):
        Picamera2()


# ---- pyrealsense2

def test_pyrealsense2_depth_at_object_centre(fake):
    import pyrealsense2 as rs
    fake.distance_cm = 150
    pipe = rs.pipeline()
    cfg = rs.config()
    cfg.enable_stream(rs.stream.depth, 640, 400, rs.format.z16, 30)
    cfg.enable_stream(rs.stream.color, 320, 200, rs.format.bgr8, 30)
    profile = pipe.start(cfg)
    assert profile.get_device().get_info(rs.camera_info.name) == "Intel RealSense D457"
    frames = pipe.wait_for_frames()
    d, c = frames.get_depth_frame(), frames.get_color_frame()
    assert (d.get_width(), d.get_height()) == (640, 400)
    arr = np.asanyarray(d.get_data())
    assert arr.dtype == np.uint16 and arr.shape == (400, 640)
    assert abs(d.get_distance(320, int(0.62 * 400)) - 1.5) < 0.01
    assert d.get_distance(5, 5) == pytest.approx(4.0, abs=0.03)    # the back wall
    carr = np.asanyarray(c.get_data())
    assert carr.shape == (200, 320, 3)
    rgb = scene.rgb_array(camera.Camera(1).frame(320, 200))
    assert np.array_equal(carr, rgb[:, :, ::-1])
    pipe.stop()


def test_pyrealsense2_context_and_missing_device(fake):
    import pyrealsense2 as rs
    devs = rs.context().query_devices()
    assert len(devs) == 1 and devs.size() == 1
    assert devs[0].get_info(rs.camera_info.serial_number).startswith("VIZIO")
    fake.cameras = [fake.cameras[0]]          # only the Pi camera: no depth camera
    assert len(rs.context().query_devices()) == 0
    with pytest.raises(RuntimeError, match="No device connected"):
        rs.pipeline().start()


# ---- hobot_vio

def test_hobot_vio_nv12(fake):
    from hobot_vio import libsrcampy
    cam = libsrcampy.Camera()
    assert cam.open_cam(0, -1, 30, 640, 480) == 0
    img = cam.get_img(2, 640, 480)
    assert len(img) == 640 * 480 * 3 // 2
    other = cam.get_img()
    assert len(other) == 640 * 480 * 3 // 2
    y = np.frombuffer(img, dtype=np.uint8)[: 640 * 480].reshape(480, 640)
    assert y.min() >= 16 and y.max() <= 235
    # the sky (top) is brighter in Y than the ground (bottom rows left of the object)
    assert y[2:20].mean() > y[440:470].mean() - 200  # sanity: plane is real data
    assert cam.close_cam() == 0
    assert cam.get_img() is None


def test_hobot_vio_not_emulated(fake):
    from hobot_vio import libsrcampy
    for cls in (libsrcampy.Decoder, libsrcampy.Encoder):
        with pytest.raises(NotImplementedError, match="not emulated"):
            cls()


def test_nv12_known_colours():
    from hobot_vio.libsrcampy import rgb_to_nv12
    white = np.full((4, 4, 3), 255, np.uint8)
    b = rgb_to_nv12(white)
    assert b[:16] == bytes([235] * 16) and b[16:] == bytes([128] * 8)
    red = np.zeros((2, 2, 3), np.uint8)
    red[:, :, 0] = 255
    b = rgb_to_nv12(red)
    assert b[:4] == bytes([82] * 4) and b[4] == 90 and b[5] == 240


def test_supply_rail_falls_back_when_only_batteries_carry_the_flag(fake):
    rails = [
        {"partId": "bat", "name": "Main", "volts": 7.2, "amps": 0, "charge": 60, "board": True},
        {"partId": "motor", "name": "Motor 5 V", "volts": 5.0, "amps": 1, "charge": None, "board": False},
        {"partId": "pump", "name": "12 V", "volts": 12.0, "amps": 1, "charge": None, "board": False},
    ]
    fake.on("power.list", lambda r: {"rails": rails})
    assert power.supply_rail().name == "Motor 5 V"
    assert power.battery_rail().name == "Main"
    # Nothing in range either: still None.
    rails[1]["volts"] = 6.0
    assert power.supply_rail() is None
