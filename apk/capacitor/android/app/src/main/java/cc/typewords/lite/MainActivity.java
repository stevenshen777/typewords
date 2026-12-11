package cc.typewords.lite;

import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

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
}
