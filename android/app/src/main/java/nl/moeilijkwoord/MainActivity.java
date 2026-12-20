package nl.moeilijkwoord;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** Het app-scherm: de webversie uit de assets, met de bewaarde woorden gedeeld met de widget. */
public class MainActivity extends Activity {
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        FrameLayout kader = new FrameLayout(this);
        kader.setBackgroundColor(0xFF1F3FD1);
        web = new WebView(this);
        web.setBackgroundColor(0xFF1F3FD1);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.addJavascriptInterface(new Brug(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("file".equals(u.getScheme())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, u));
                return true;
            }
        });
        kader.addView(web);
        kader.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(i.left, i.top, i.right, i.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(kader);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        // De widget kan intussen woorden bewaard hebben: laat de pagina de lijst opnieuw lezen.
        web.evaluateJavascript("window.herlaad && window.herlaad()", null);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** Door index.html gebruikt in plaats van localStorage. */
    private final class Brug {
        @JavascriptInterface
        public String getSaved() {
            return Opslag.bewaardJson(MainActivity.this);
        }

        @JavascriptInterface
        public void setSaved(String json) {
            Opslag.zetBewaardJson(MainActivity.this, json);
            WoordWidget.vernieuwAlles(getApplicationContext());
        }
    }
}
