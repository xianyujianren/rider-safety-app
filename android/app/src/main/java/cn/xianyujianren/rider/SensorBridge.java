package cn.xianyujianren.rider;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 把手机的原生传感器与定位桥接给 WebView 里的页面。
 *
 * 为什么需要它：Android WebView 默认不派发 devicemotion 事件（网页里拿不到加速度），
 * 定位虽然能用 navigator.geolocation，但速度字段在部分机型上恒定为空。
 * 所以这里直接用 SensorManager / LocationManager 采样，再以 JS 调用的形式推回页面：
 *
 *   window.__nativeAccel([ [x,y,z,t], ... ])   —— 加速度（m/s²，线性加速度优先）
 *   window.__nativeGeo({"lat":..,"lon":..,"speed":..,"acc":..,"t":..})
 *
 * 页面侧优先用这条通道，浏览器里没有 AndroidSensors 时自动回退到 navigator API。
 */
public class SensorBridge implements SensorEventListener {

    private static final long FLUSH_MS = 120;      // 攒够 120ms 或 8 个样本就推一次，避免 50Hz 高频 evaluateJavascript
    private static final int FLUSH_COUNT = 8;

    private final Context ctx;
    private final WebView web;
    private final SensorManager sensorManager;
    private final Handler main = new Handler(Looper.getMainLooper());

    private Sensor linearAccel;   // TYPE_LINEAR_ACCELERATION：已扣掉重力，最适合判急刹
    private Sensor rawAccel;      // 没有线性加速度传感器时的兜底
    private boolean useLinear;
    private boolean motionOn;

    private final JSONArray accelBuf = new JSONArray();
    private long lastFlush;

    private LocationManager locationManager;
    private LocationListener locationListener;
    private boolean locationOn;

    private int accelSamples;
    private int geoSamples;

    public SensorBridge(Context ctx, WebView web) {
        this.ctx = ctx.getApplicationContext();
        this.web = web;
        this.sensorManager = (SensorManager) this.ctx.getSystemService(Context.SENSOR_SERVICE);
        this.locationManager = (LocationManager) this.ctx.getSystemService(Context.LOCATION_SERVICE);
        if (sensorManager != null) {
            linearAccel = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
            rawAccel = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            useLinear = linearAccel != null;
        }
    }

    private void js(final String script) {
        web.post(new Runnable() {
            @Override
            public void run() {
                try {
                    web.evaluateJavascript(script, null);
                } catch (Exception ignored) {
                }
            }
        });
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** 页面问：这台机器有什么、现在开着什么 */
    @JavascriptInterface
    public String status() {
        JSONObject o = new JSONObject();
        try {
            o.put("native", true);
            o.put("hasLinear", linearAccel != null);
            o.put("hasAccel", rawAccel != null);
            o.put("hasGps", locationManager != null && locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER));
            o.put("locationPermission", granted(Manifest.permission.ACCESS_FINE_LOCATION)
                    || granted(Manifest.permission.ACCESS_COARSE_LOCATION));
            o.put("motionOn", motionOn);
            o.put("locationOn", locationOn);
            o.put("accelSamples", accelSamples);
            o.put("geoSamples", geoSamples);
        } catch (JSONException ignored) {
        }
        return o.toString();
    }

    /** 开始采加速度（约 50Hz） */
    @JavascriptInterface
    public boolean startMotion() {
        if (sensorManager == null) return false;
        Sensor s = useLinear ? linearAccel : rawAccel;
        if (s == null) return false;
        if (motionOn) return true;
        motionOn = sensorManager.registerListener(this, s, SensorManager.SENSOR_DELAY_GAME, main);
        return motionOn;
    }

    @JavascriptInterface
    public void stopMotion() {
        if (sensorManager != null && motionOn) {
            sensorManager.unregisterListener(this);
            motionOn = false;
        }
        flushAccel(true);
    }

    /** 开始定位（1 秒一次，要速度） */
    @JavascriptInterface
    public boolean startLocation() {
        if (locationManager == null) return false;
        if (!granted(Manifest.permission.ACCESS_FINE_LOCATION) && !granted(Manifest.permission.ACCESS_COARSE_LOCATION)) {
            return false;
        }
        if (locationOn) return true;
        locationListener = new LocationListener() {
            @Override
            public void onLocationChanged(Location loc) {
                geoSamples++;
                JSONObject o = new JSONObject();
                try {
                    o.put("lat", loc.getLatitude());
                    o.put("lon", loc.getLongitude());
                    o.put("speed", loc.hasSpeed() ? loc.getSpeed() : JSONObject.NULL);   // m/s
                    o.put("acc", loc.hasAccuracy() ? loc.getAccuracy() : JSONObject.NULL);
                    o.put("t", loc.getTime());
                } catch (JSONException ignored) {
                }
                js("window.__nativeGeo&&window.__nativeGeo(" + o + ")");
            }

            @Override
            public void onProviderEnabled(String provider) {}

            @Override
            public void onProviderDisabled(String provider) {}

            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}
        };
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, locationListener, Looper.getMainLooper());
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 1000L, 0f, locationListener, Looper.getMainLooper());
            }
            locationOn = true;
        } catch (SecurityException e) {
            locationOn = false;
        }
        return locationOn;
    }

    @JavascriptInterface
    public void stopLocation() {
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (SecurityException ignored) {
            }
        }
        locationListener = null;
        locationOn = false;
    }

    @JavascriptInterface
    public void stopAll() {
        stopMotion();
        stopLocation();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        float x = event.values[0], y = event.values[1], z = event.values[2];
        if (!useLinear) {
            // 只有加速度计时把重力近似扣掉（y 轴朝下），页面侧仍按"含重力"处理会更稳，这里只做粗扣
            // 页面 onMotion 会把已扣重力的样本当 acceleration 用，所以这里保持原始值即可
        }
        accelSamples++;
        try {
            JSONArray one = new JSONArray();
            one.put(Math.round(x * 1000) / 1000.0);
            one.put(Math.round(y * 1000) / 1000.0);
            one.put(Math.round(z * 1000) / 1000.0);
            one.put(event.timestamp / 1000000L);
            accelBuf.put(one);
        } catch (JSONException ignored) {
        }
        long now = System.currentTimeMillis();
        if (accelBuf.length() >= FLUSH_COUNT || now - lastFlush >= FLUSH_MS) {
            flushAccel(false);
        }
    }

    private void flushAccel(boolean force) {
        if (accelBuf.length() == 0) return;
        final String payload = accelBuf.toString();
        accelBuf.length();
        lastFlush = System.currentTimeMillis();
        // linear=true：这些样本已经扣掉重力；false：原始加速度，页面按含重力算
        js("window.__nativeAccel&&window.__nativeAccel(" + payload + "," + (useLinear ? "true" : "false") + ")");
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}
}
