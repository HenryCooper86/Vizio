import { CATALOG } from "./catalog";
import { CABLE_TYPES } from "./ports";
import {
  OFFICIAL_SHOP_HOSTS,
  SEARCH_SHOP,
  buyUrl,
  isShopUrl,
  searchBuy,
  searchUrl,
  taobaoSearchUrl,
} from "./shops";

describe("isShopUrl", () => {
  it("accepts marketplace and official-shop https URLs", () => {
    expect(isShopUrl("https://item.taobao.com/x")).toBe(true);
    expect(isShopUrl("https://www.jd.com/")).toBe(true);
    expect(isShopUrl("https://detail.tmall.com/x")).toBe(true);
    expect(isShopUrl("https://taobao.com/")).toBe(true);
    for (const host of OFFICIAL_SHOP_HOSTS)
      expect(isShopUrl(`https://${host}/x`), host).toBe(true);
  });

  it("rejects other schemes, look-alike hosts and unrelated hosts", () => {
    expect(isShopUrl("http://item.taobao.com/x")).toBe(false);
    expect(isShopUrl("https://taobao.com.evil.cn/")).toBe(false);
    expect(isShopUrl("https://eviltaobao.com/")).toBe(false);
    expect(isShopUrl("https://user@evil.cn@item.taobao.com.evil.cn/")).toBe(false);
    expect(isShopUrl("javascript:alert(1)")).toBe(false);
    expect(isShopUrl("https://example.com")).toBe(false);
    expect(isShopUrl("not a url")).toBe(false);
  });
});

describe("searchUrl", () => {
  it("is a shop URL carrying the URL-encoded query", () => {
    const q = "L298N 电机驱动模块";
    const url = searchUrl(q);
    expect(isShopUrl(url)).toBe(true);
    expect(url).toContain(encodeURIComponent(q));
    expect(SEARCH_SHOP).toBe("JD search");
  });
});

// Every Buy link's URL as it was before queries moved into the data.
const JD_URLS: [string, string][] = [
  ["arduino-uno-r3", "https://search.jd.com/Search?keyword=Arduino%20UNO%20R3%20%E5%BC%80%E5%8F%91%E6%9D%BF%20%E5%8E%9F%E8%A3%85&enc=utf-8"],
  ["esp32-devkitc", "https://search.jd.com/Search?keyword=ESP32-DevKitC%20%E5%BC%80%E5%8F%91%E6%9D%BF%20%E4%B9%90%E9%91%AB&enc=utf-8"],
  ["raspberry-pi-5", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE5%204GB%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["rdk-x5", "https://search.jd.com/Search?keyword=RDK%20X5%20%E6%97%AD%E6%97%A5X5%204GB%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["rdk-x3", "https://search.jd.com/Search?keyword=RDK%20X3%20%E6%97%AD%E6%97%A5X3%E6%B4%BE%202GB%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["rdk-x3-module", "https://search.jd.com/Search?keyword=RDK%20X3%20Module%202GB%20%E6%A0%B8%E5%BF%83%E6%A8%A1%E7%BB%84&enc=utf-8"],
  ["rdk-s100", "https://search.jd.com/Search?keyword=RDK%20S100%2080TOPS%20%E5%BC%80%E5%8F%91%E5%A5%97%E4%BB%B6&enc=utf-8"],
  ["pi-pico-2", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE%20Pico%202%20RP2350%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["esp32-s3-devkitc-1", "https://search.jd.com/Search?keyword=ESP32-S3-DevKitC-1%20N8R8%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["arduino-nano", "https://search.jd.com/Search?keyword=Arduino%20Nano%20ATmega328P%20%E5%BC%80%E5%8F%91%E6%9D%BF%20%E5%8E%9F%E8%A3%85&enc=utf-8"],
  ["arduino-mega-2560-r3", "https://search.jd.com/Search?keyword=Arduino%20Mega%202560%20R3%20%E5%BC%80%E5%8F%91%E6%9D%BF%20%E5%8E%9F%E8%A3%85&enc=utf-8"],
  ["raspberry-pi-4", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE4B%204GB%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["pi-pico-w", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE%20Pico%20W%20RP2040%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["esp32-c3-devkitm-1", "https://search.jd.com/Search?keyword=ESP32-C3-DevKitM-1%20%E5%BC%80%E5%8F%91%E6%9D%BF&enc=utf-8"],
  ["tt-gear-motor", "https://search.jd.com/Search?keyword=TT%E9%A9%AC%E8%BE%BE%20%E5%87%8F%E9%80%9F%E7%94%B5%E6%9C%BA%20%E9%BB%84%E8%89%B2&enc=utf-8"],
  ["sg90", "https://search.jd.com/Search?keyword=SG90%20%E8%88%B5%E6%9C%BA%209g&enc=utf-8"],
  ["mg90s", "https://search.jd.com/Search?keyword=MG90S%20%E8%88%B5%E6%9C%BA%20%E9%87%91%E5%B1%9E%E9%BD%BF%E8%BD%AE%209g&enc=utf-8"],
  ["mg996r", "https://search.jd.com/Search?keyword=MG996R%20%E8%88%B5%E6%9C%BA%20%E9%87%91%E5%B1%9E%E9%BD%BF%E8%BD%AE%20180%E5%BA%A6&enc=utf-8"],
  ["sts3215", "https://search.jd.com/Search?keyword=STS3215%20%E6%80%BB%E7%BA%BF%E8%88%B5%E6%9C%BA%20%E9%A3%9E%E7%89%B9&enc=utf-8"],
  ["nema17-stepper", "https://search.jd.com/Search?keyword=42%E6%AD%A5%E8%BF%9B%E7%94%B5%E6%9C%BA%2017HS4401%201.7A&enc=utf-8"],
  ["n20-encoder-motor", "https://search.jd.com/Search?keyword=N20%20%E5%87%8F%E9%80%9F%E7%94%B5%E6%9C%BA%20%E5%B8%A6%E7%BC%96%E7%A0%81%E5%99%A8&enc=utf-8"],
  ["l298n", "https://search.jd.com/Search?keyword=L298N%20%E7%94%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["tb6612fng", "https://search.jd.com/Search?keyword=TB6612FNG%20%E7%94%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["drv8833", "https://search.jd.com/Search?keyword=DRV8833%20%E7%94%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["a4988", "https://search.jd.com/Search?keyword=A4988%20%E6%AD%A5%E8%BF%9B%E7%94%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["drv8825", "https://search.jd.com/Search?keyword=DRV8825%20%E6%AD%A5%E8%BF%9B%E7%94%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["pca9685", "https://search.jd.com/Search?keyword=PCA9685%2016%E8%B7%AF%E8%88%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%9D%BF&enc=utf-8"],
  ["bus-servo-adapter", "https://search.jd.com/Search?keyword=%E6%80%BB%E7%BA%BF%E8%88%B5%E6%9C%BA%E9%A9%B1%E5%8A%A8%E6%9D%BF%20%E4%B8%B2%E5%8F%A3%E8%88%B5%E6%9C%BA%E8%B0%83%E8%AF%95%E6%9D%BF&enc=utf-8"],
  ["hc-sr04", "https://search.jd.com/Search?keyword=HC-SR04%20%E8%B6%85%E5%A3%B0%E6%B3%A2%E6%B5%8B%E8%B7%9D%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["tcrt5000", "https://search.jd.com/Search?keyword=TCRT5000%20%E7%BA%A2%E5%A4%96%E5%BE%AA%E8%BF%B9%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["mpu6050-gy521", "https://search.jd.com/Search?keyword=GY-521%20MPU6050%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["bme280", "https://search.jd.com/Search?keyword=BME280%20%E6%B8%A9%E6%B9%BF%E5%BA%A6%E6%B0%94%E5%8E%8B%E4%BC%A0%E6%84%9F%E5%99%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["bh1750", "https://search.jd.com/Search?keyword=GY-302%20BH1750%20%E5%85%89%E7%85%A7%E4%BC%A0%E6%84%9F%E5%99%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["vl53l0x", "https://search.jd.com/Search?keyword=VL53L0X%20%E6%BF%80%E5%85%89%E6%B5%8B%E8%B7%9D%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["pir-hc-sr501", "https://search.jd.com/Search?keyword=HC-SR501%20%E4%BA%BA%E4%BD%93%E7%BA%A2%E5%A4%96%E6%84%9F%E5%BA%94%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["dht22", "https://search.jd.com/Search?keyword=DHT22%20AM2302%20%E6%B8%A9%E6%B9%BF%E5%BA%A6%E4%BC%A0%E6%84%9F%E5%99%A8&enc=utf-8"],
  ["gps-neo6m", "https://search.jd.com/Search?keyword=NEO-6M%20GPS%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["ir-obstacle-ky032", "https://search.jd.com/Search?keyword=KY-032%20%E7%BA%A2%E5%A4%96%E9%81%BF%E9%9A%9C%E4%BC%A0%E6%84%9F%E5%99%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["photoresistor-ky018", "https://search.jd.com/Search?keyword=KY-018%20%E5%85%89%E6%95%8F%E7%94%B5%E9%98%BB%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["soil-moisture-capacitive", "https://search.jd.com/Search?keyword=%E7%94%B5%E5%AE%B9%E5%BC%8F%E5%9C%9F%E5%A3%A4%E6%B9%BF%E5%BA%A6%E4%BC%A0%E6%84%9F%E5%99%A8%20v1.2&enc=utf-8"],
  ["pi-camera-module-3", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE%20%E6%91%84%E5%83%8F%E5%A4%B4%20Camera%20Module%203&enc=utf-8"],
  ["rdk-x5-camera-rs800w", "https://search.jd.com/Search?keyword=RDK%20X5%20%E6%91%84%E5%83%8F%E5%A4%B4%20RS800W&enc=utf-8"],
  ["rdk-x3-camera-rs400w", "https://search.jd.com/Search?keyword=RDK%20X3%20%E6%91%84%E5%83%8F%E5%A4%B4%20RS400W&enc=utf-8"],
  ["rdk-x3-camera-rs800w", "https://search.jd.com/Search?keyword=RDK%20X3%20%E6%91%84%E5%83%8F%E5%A4%B4%20RS800W&enc=utf-8"],
  ["rdk-stereo-camera", "https://search.jd.com/Search?keyword=RDK%20%E5%8F%8C%E7%9B%AE%E6%91%84%E5%83%8F%E5%A4%B4%E6%A8%A1%E7%BB%84%20%E7%AB%8B%E4%BD%93%E7%9B%B8%E6%9C%BA&enc=utf-8"],
  ["arducam-mini-2mp-plus", "https://search.jd.com/Search?keyword=" + encodeURIComponent("Arducam Mini 2MP Plus OV2640 SPI 摄像头模块") + "&enc=utf-8"],
  ["yahboom-imx219-camera", "https://search.jd.com/Search?keyword=%E4%BA%9A%E5%8D%9A%E6%99%BA%E8%83%BD%20IMX219%20%E6%91%84%E5%83%8F%E5%A4%B4%2077%E5%BA%A6&enc=utf-8"],
  ["realsense-d457", "https://search.jd.com/Search?keyword=Intel%20RealSense%20D457%20GMSL&enc=utf-8"],
  ["ld19-lidar", "https://search.jd.com/Search?keyword=LD19%20%E6%BF%80%E5%85%89%E9%9B%B7%E8%BE%BE%20DTOF%20360%E5%BA%A6&enc=utf-8"],
  ["aa-pack-4", "https://search.jd.com/Search?keyword=4%E8%8A%825%E5%8F%B7%E7%94%B5%E6%B1%A0%E7%9B%92%20%E5%B8%A6%E5%BC%80%E5%85%B3&enc=utf-8"],
  ["aa-pack-6", "https://search.jd.com/Search?keyword=6%E8%8A%825%E5%8F%B7%E7%94%B5%E6%B1%A0%E7%9B%92%20%E5%B8%A6%E5%BC%80%E5%85%B3&enc=utf-8"],
  ["battery-9v", "https://search.jd.com/Search?keyword=9V%20%E7%A2%B1%E6%80%A7%E7%94%B5%E6%B1%A0%206LR61%20%E6%96%B9%E5%9D%97%E7%94%B5%E6%B1%A0&enc=utf-8"],
  ["lipo-2s", "https://search.jd.com/Search?keyword=2S%207.4V%20%E9%94%82%E7%94%B5%E6%B1%A0%20%E8%88%AA%E6%A8%A1%201000mAh&enc=utf-8"],
  ["lipo-3s", "https://search.jd.com/Search?keyword=3S%2011.1V%20%E9%94%82%E7%94%B5%E6%B1%A0%20%E8%88%AA%E6%A8%A1%201000mAh&enc=utf-8"],
  ["lm2596", "https://search.jd.com/Search?keyword=LM2596%20%E9%99%8D%E5%8E%8B%E6%A8%A1%E5%9D%97%20DC-DC%20%E5%8F%AF%E8%B0%83&enc=utf-8"],
  ["max17048-fuel-gauge", "https://search.jd.com/Search?keyword=MAX17048%20%E9%94%82%E7%94%B5%E6%B1%A0%20%E7%94%B5%E9%87%8F%E8%AE%A1%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["pololu-s9v11f5", "https://search.jd.com/Search?keyword=Pololu%20S9V11F5%205V%20%E5%8D%87%E9%99%8D%E5%8E%8B%E7%A8%B3%E5%8E%8B%E5%99%A8&enc=utf-8"],
  ["pololu-s9v11f3s5", "https://search.jd.com/Search?keyword=Pololu%20S9V11F3S5%203.3V%20%E5%8D%87%E9%99%8D%E5%8E%8B%E7%A8%B3%E5%8E%8B%E5%99%A8&enc=utf-8"],
  ["husb238-pd", "https://search.jd.com/Search?keyword=HUSB238%20USB-C%20PD%20%E8%AF%B1%E9%AA%97%20%E5%BF%AB%E5%85%85%20%E8%A7%A6%E5%8F%91%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["bno085", "https://search.jd.com/Search?keyword=BNO085%20%E4%B9%9D%E8%BD%B4%E5%A7%BF%E6%80%81%E4%BC%A0%E6%84%9F%E5%99%A8%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["lipo-1s", "https://search.jd.com/Search?keyword=3.7V%20%E9%94%82%E7%94%B5%E6%B1%A0%20%E8%81%9A%E5%90%88%E7%89%A9%201200mAh%20JST&enc=utf-8"],
  ["tp4056-module", "https://search.jd.com/Search?keyword=TP4056%20%E5%85%85%E7%94%B5%E6%A8%A1%E5%9D%97%20%E5%B8%A6%E4%BF%9D%E6%8A%A4%20Type-C&enc=utf-8"],
  ["mt3608", "https://search.jd.com/Search?keyword=MT3608%20%E5%8D%87%E5%8E%8B%E6%A8%A1%E5%9D%97%20DC-DC%20%E5%8F%AF%E8%B0%83&enc=utf-8"],
  ["neopixel-ring-16", "https://search.jd.com/Search?keyword=NeoPixel%20%E5%9C%86%E7%8E%AF%2016%E4%BD%8D%20WS2812&enc=utf-8"],
  ["rdk-x5-power-adapter", "https://search.jd.com/Search?keyword=RDK%20X5%20%E7%94%B5%E6%BA%90%E9%80%82%E9%85%8D%E5%99%A8%205V5A%2027W&enc=utf-8"],
  ["rdk-x5-poe-module", "https://search.jd.com/Search?keyword=RDK%20X5%20PoE%20%E4%BE%9B%E7%94%B5%E6%A8%A1%E5%9D%97&enc=utf-8"],
  // Added with the part (R157), after the refactor this list pins.
  ["power-supply-12v-5a", "https://search.jd.com/Search?keyword=12V%205A%20%E7%94%B5%E6%BA%90%E9%80%82%E9%85%8D%E5%99%A8%20DC%205.5*2.1&enc=utf-8"],
  ["level-shifter-bss138", "https://search.jd.com/Search?keyword=4%E8%B7%AF%20%E5%8F%8C%E5%90%91%E7%94%B5%E5%B9%B3%E8%BD%AC%E6%8D%A2%E6%A8%A1%E5%9D%97%205V%203.3V&enc=utf-8"],
  ["rdk-x3-camera-adapter", "https://search.jd.com/Search?keyword=RDK%20X3%20%E6%91%84%E5%83%8F%E5%A4%B4%E8%BD%AC%E6%8E%A5%E6%9D%BF&enc=utf-8"],
  ["rdk-s100-camera-board", "https://search.jd.com/Search?keyword=RDK%20S100%20%E6%91%84%E5%83%8F%E5%A4%B4%E6%89%A9%E5%B1%95%E6%9D%BF&enc=utf-8"],
  ["push-button-6mm", "https://search.jd.com/Search?keyword=6x6%20%E8%BD%BB%E8%A7%A6%E5%BC%80%E5%85%B3%20%E5%9B%9B%E8%84%9A&enc=utf-8"],
  ["limit-switch", "https://search.jd.com/Search?keyword=%E5%BE%AE%E5%8A%A8%E5%BC%80%E5%85%B3%20%E6%BB%9A%E8%BD%AE%E6%91%87%E8%87%82%203%E8%84%9A&enc=utf-8"],
  ["ssd1306-oled-i2c", "https://search.jd.com/Search?keyword=0.96%E5%AF%B8%20OLED%E6%98%BE%E7%A4%BA%E5%B1%8F%E6%A8%A1%E5%9D%97%20IIC%204%E9%92%88&enc=utf-8"],
  ["ssd1306-oled-128x32-i2c", "https://search.jd.com/Search?keyword=0.91%E5%AF%B8%20OLED%E6%98%BE%E7%A4%BA%E5%B1%8F%E6%A8%A1%E5%9D%97%20IIC%20128x32%204%E9%92%88&enc=utf-8"],
  ["sh1106-oled-i2c", "https://search.jd.com/Search?keyword=1.3%E5%AF%B8%20OLED%E6%98%BE%E7%A4%BA%E5%B1%8F%E6%A8%A1%E5%9D%97%20IIC%20SH1106%204%E9%92%88&enc=utf-8"],
  ["waveshare-oled-049-i2c", "https://search.jd.com/Search?keyword=0.49%E5%AF%B8%20OLED%E6%98%BE%E7%A4%BA%E5%B1%8F%E6%A8%A1%E5%9D%97%20IIC%2064x32&enc=utf-8"],
  ["lcd-1602-i2c", "https://search.jd.com/Search?keyword=LCD1602%20%E6%B6%B2%E6%99%B6%E5%B1%8F%20IIC%20I2C%20%E8%BD%AC%E6%8E%A5%E6%9D%BF&enc=utf-8"],
  ["ds3231", "https://search.jd.com/Search?keyword=DS3231%20%E6%97%B6%E9%92%9F%E6%A8%A1%E5%9D%97%20RTC&enc=utf-8"],
  ["max7219-matrix", "https://search.jd.com/Search?keyword=MAX7219%20%E7%82%B9%E9%98%B5%E6%A8%A1%E5%9D%97%208x8&enc=utf-8"],
  ["tm1637-display", "https://search.jd.com/Search?keyword=TM1637%20%E5%9B%9B%E4%BD%8D%E6%95%B0%E7%A0%81%E7%AE%A1%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["max7219-digits", "https://search.jd.com/Search?keyword=MAX7219%208%E4%BD%8D%E6%95%B0%E7%A0%81%E7%AE%A1%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["ht16k33-alphanumeric", "https://search.jd.com/Search?keyword=HT16K33%20%E5%9B%9B%E4%BD%8D%E5%AD%97%E6%AF%8D%E6%95%B0%E5%AD%97%E6%98%BE%E7%A4%BA%E5%B1%8F&enc=utf-8"],
  ["epaper-2in13-v4", "https://search.jd.com/Search?keyword=%E5%BE%AE%E9%9B%AA%202.13%E5%AF%B8%20%E5%A2%A8%E6%B0%B4%E5%B1%8F%20e-Paper%20V4&enc=utf-8"],
  ["st7735r-tft-128x160", "https://search.jd.com/Search?keyword=1.8%E5%AF%B8%20TFT%20%E5%BD%A9%E5%B1%8F%20ST7735%20SPI%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["st7789-tft-240x240", "https://search.jd.com/Search?keyword=1.54%E5%AF%B8%20TFT%20ST7789%20240x240%20IPS%20%E5%BD%A9%E5%B1%8F%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["gc9a01-tft-round", "https://search.jd.com/Search?keyword=1.28%E5%AF%B8%20%E5%9C%86%E5%BD%A2%20LCD%20GC9A01%20SPI%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["ili9341-tft-touch", "https://search.jd.com/Search?keyword=2.8%E5%AF%B8%20TFT%20%E8%A7%A6%E6%91%B8%E5%B1%8F%20ILI9341%20SPI%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["ssd1351-oled-128x128", "https://search.jd.com/Search?keyword=1.5%E5%AF%B8%20OLED%20%E5%BD%A9%E5%B1%8F%20SSD1351%20SPI%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["ssd1331-oled-96x64", "https://search.jd.com/Search?keyword=0.96%E5%AF%B8%20OLED%20%E5%BD%A9%E5%B1%8F%20SSD1331%20SPI%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["sharp-memory-lcd-144x168", "https://search.jd.com/Search?keyword=%E5%A4%8F%E6%99%AE%20Memory%20LCD%201.3%E5%AF%B8%20%E5%B1%8F%E5%B9%95%20%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["hc05-bluetooth", "https://search.jd.com/Search?keyword=HC-05%20%E8%93%9D%E7%89%99%E6%A8%A1%E5%9D%97%20%E4%B8%BB%E4%BB%8E%E4%B8%80%E4%BD%93&enc=utf-8"],
  ["nrf24l01", "https://search.jd.com/Search?keyword=NRF24L01%20%E6%97%A0%E7%BA%BF%E6%A8%A1%E5%9D%97%202.4G&enc=utf-8"],
  ["relay-module-5v-1ch", "https://search.jd.com/Search?keyword=5V%20%E7%BB%A7%E7%94%B5%E5%99%A8%E6%A8%A1%E5%9D%97%201%E8%B7%AF%20%E5%85%89%E8%80%A6%E9%9A%94%E7%A6%BB&enc=utf-8"],
  ["ws2812b-strip", "https://search.jd.com/Search?keyword=WS2812B%20%E7%81%AF%E5%B8%A6&enc=utf-8"],
  ["led-5mm", "https://search.jd.com/Search?keyword=5mm%20LED%20%E5%8F%91%E5%85%89%E4%BA%8C%E6%9E%81%E7%AE%A1&enc=utf-8"],
  ["buzzer-ky006", "https://search.jd.com/Search?keyword=KY-006%20%E6%97%A0%E6%BA%90%E8%9C%82%E9%B8%A3%E5%99%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["joystick-ky023", "https://search.jd.com/Search?keyword=KY-023%20%E5%8F%8C%E8%BD%B4%E6%91%87%E6%9D%86%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["potentiometer-10k", "https://search.jd.com/Search?keyword=10K%20%E7%94%B5%E4%BD%8D%E5%99%A8&enc=utf-8"],
  ["rotary-encoder-ky040", "https://search.jd.com/Search?keyword=KY-040%20%E6%97%8B%E8%BD%AC%E7%BC%96%E7%A0%81%E5%99%A8%E6%A8%A1%E5%9D%97&enc=utf-8"],
  ["pi-5-camera-cable", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE5%20%E6%91%84%E5%83%8F%E5%A4%B4%E6%8E%92%E7%BA%BF%20%E6%A0%87%E5%87%86%E8%BD%AC%E8%BF%B7%E4%BD%A0%2022pin%2015pin&enc=utf-8"],
  ["bus-servo-cable", "https://search.jd.com/Search?keyword=3P%20%E6%80%BB%E7%BA%BF%E8%88%B5%E6%9C%BA%E7%BA%BF%20%E9%A3%9E%E7%89%B9%20300mm&enc=utf-8"],
  ["seeed-mini-fakra-4in1-cable", "https://search.jd.com/Search?keyword=Seeed%20Mini-Fakra%204%E5%90%881%20%E7%BA%BF%E7%BC%86%20GMSL&enc=utf-8"],
  ["micro-oled-hdmi-kit", "https://search.jd.com/Search?keyword=Sony%20ECX335%200.71%E5%AF%B8%20micro%20OLED%20HDMI%20%E9%A9%B1%E5%8A%A8%E6%9D%BF%20%E5%A5%97%E4%BB%B6&enc=utf-8"],
  ["micro-hdmi-to-hdmi-cable", "https://search.jd.com/Search?keyword=%E6%A0%91%E8%8E%93%E6%B4%BE%20%E5%AE%98%E6%96%B9%20Micro%20HDMI%20%E8%BD%AC%20HDMI%20%E7%BA%BF%201%E7%B1%B3&enc=utf-8"],
  ["micro-hdmi-cable", "https://search.jd.com/Search?keyword=Micro%20HDMI%20%E5%85%AC%E5%AF%B9%E5%85%AC%20%E7%BA%BF%20%E5%8F%8C%E5%A4%B4%20%E5%BE%AE%E5%9E%8BHDMI&enc=utf-8"],
];

describe("buyUrl", () => {
  const all = [
    ...CATALOG.map((p) => ({ id: p.id, buy: p.buy })),
    ...CABLE_TYPES.map((c) => ({ id: c.id, buy: c.buy })),
  ].filter((x) => x.buy);

  it("JD output is byte-identical to the URLs before the refactor", () => {
    // By id, so the catalog's order (R196 moved the screens) doesn't matter.
    const expected = Object.fromEntries(JD_URLS);
    expect(Object.fromEntries(all.map((x) => [x.id, buyUrl(x.buy!, "jd")]))).toEqual(expected);
    expect(Object.fromEntries(all.map((x) => [x.id, x.buy!.url]))).toEqual(expected);
  });

  it("Taobao links are s.taobao.com shop URLs with the same keyword", () => {
    for (const x of all) {
      const jd = new URL(buyUrl(x.buy!, "jd")).searchParams.get("keyword");
      const url = buyUrl(x.buy!, "taobao");
      expect(isShopUrl(url), x.id).toBe(true);
      const u = new URL(url);
      expect(u.hostname, x.id).toBe("s.taobao.com");
      expect(u.searchParams.get("q"), x.id).toBe(jd);
    }
  });

  it("every catalog Buy link keeps its query", () => {
    for (const x of all) expect(x.buy!.query, x.id).toBeTruthy();
  });

  it("a link with no query is its fixed URL for both shops", () => {
    const fixed = { url: "https://item.jd.com/1.html", shop: "JD" };
    expect(buyUrl(fixed, "jd")).toBe(fixed.url);
    expect(buyUrl(fixed, "taobao")).toBe(fixed.url);
  });

  it("searchBuy carries the query and the JD URL", () => {
    expect(searchBuy("L298N 电机驱动模块")).toEqual({
      url: searchUrl("L298N 电机驱动模块"),
      shop: SEARCH_SHOP,
      query: "L298N 电机驱动模块",
    });
  });

  it("encodes spaces, & # + % ? and Chinese so the query stays one value", () => {
    const q = "a b&c#d+e%f?g=h 舵机/9g";
    for (const url of [searchUrl(q), taobaoSearchUrl(q)]) {
      const u = new URL(url);
      expect(isShopUrl(url)).toBe(true);
      expect(u.hash).toBe("");
      const key = u.hostname === "s.taobao.com" ? "q" : "keyword";
      expect(u.searchParams.get(key)).toBe(q);
      expect([...u.searchParams.keys()]).toEqual(
        key === "q" ? ["q"] : ["keyword", "enc"],
      );
    }
    expect(taobaoSearchUrl("a b")).toBe("https://s.taobao.com/search?q=a%20b");
  });
});
