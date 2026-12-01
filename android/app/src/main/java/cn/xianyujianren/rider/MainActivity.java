package cn.xianyujianren.rider;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeActivity;

/**
 * 原生层只做两件事：
 *  1. 首次启动申请定位 / 相机运行时权限；
 *  2. 把原生传感器 + 定位通过 SensorBridge 暴露给页面（Android WebView 不派发 devicemotion）。
 *
 * 注意：WebChromeClient 必须继续是 Capacitor 的 BridgeWebChromeClient —— 相机的
 * getUserMedia(onPermissionRequest) 与定位提示都由它实现；换成原生 WebChromeClient
 * 会让 getUserMedia 直接被 deny，表现就是"给了相机权限但打不开"。
 */
public class MainActivity extends BridgeActivity {

    private static final int REQ_SENSORS = 1001;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        requestRuntimePermissions();

        final WebView webView = getBridge().getWebView();
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setGeolocationEnabled(true);
        webView.setWebContentsDebuggingEnabled(true);

        // 原生传感器 / 定位桥（页面里是 window.AndroidSensors）
        webView.addJavascriptInterface(new SensorBridge(this, webView), "AndroidSensors");

        // 保留 Capacitor 的实现（相机 getUserMedia、文件选择、对话框），只把定位提示改成"已授权就直放"
        webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                boolean allowed = has(Manifest.permission.ACCESS_FINE_LOCATION)
                        || has(Manifest.permission.ACCESS_COARSE_LOCATION);
                if (allowed) {
                    callback.invoke(origin, true, true);
                } else {
                    super.onGeolocationPermissionsShowPrompt(origin, callback);
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        // 用户在系统弹窗里点完之后，页面会再问一次 native 状态
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    webView.evaluateJavascript("window.__nativePermChanged&&window.__nativePermChanged()", null);
                }
            });
        }
    }

    private void requestRuntimePermissions() {
        boolean needLocation = !has(Manifest.permission.ACCESS_FINE_LOCATION);
        boolean needCamera = !has(Manifest.permission.CAMERA);
        if (!needLocation && !needCamera) return;
        ActivityCompat.requestPermissions(this, new String[]{
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.CAMERA
        }, REQ_SENSORS);
    }

    private boolean has(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }
}
