package cc.typewords.lite;

import android.content.res.Configuration;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** 当前是否接着实体键盘（Type-C / 蓝牙）。前端据此决定是否持续保持隐藏输入框的焦点 */
    private boolean hasHardwareKeyboard() {
        Configuration config = getResources().getConfiguration();
        return config.keyboard != Configuration.KEYBOARD_NOKEYS
            || config.hardKeyboardHidden == Configuration.HARDKEYBOARDHIDDEN_NO;
    }

    /**
     * 平板上没有硬件返回键，系统返回手势直接退出体验很差。
     * 交给前端决定：页面能处理就留在 App 内，返回 "exit" 时才真正退出。
     */
    @Override
    public void onBackPressed() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
            "(function(){try{return window.__twBack?window.__twBack():'exit'}catch(e){return 'exit'}})()",
            value -> {
                if (value == null || value.contains("null") || value.contains("exit")) {
                    MainActivity.super.onBackPressed();
                }
            }
        );
    }

    @Override
    protected void onCreate(android.os.Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new HardwareKeyboardBridge(), "TwHardware");
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            String flag = hasHardwareKeyboard() ? "true" : "false";
            webView.post(() -> webView.evaluateJavascript("window.__twHwKeyboard=" + flag, null));
        }
    }

        /** 供前端查询是否接了实体键盘 */
        public class HardwareKeyboardBridge {
            @JavascriptInterface
            public boolean hasHardwareKeyboard() {
                return MainActivity.this.hasHardwareKeyboard();
            }
        }
}
