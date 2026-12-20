package nl.moeilijkwoord;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;

/** De widget op het startscherm: woord van de dag, "Ander woord" en het lint om te bewaren. */
public class WoordWidget extends AppWidgetProvider {
    static final String ANDER = "nl.moeilijkwoord.ANDER", BEWAAR = "nl.moeilijkwoord.BEWAAR";
    private static final int KLEIN = 0, MIDDEL = 1, GROOT = 2;

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) teken(ctx, mgr, id);
        planMiddernacht(ctx);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle opties) {
        teken(ctx, mgr, id);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (ANDER.equals(a)) {
            Opslag.anderWoord(ctx);
            vernieuwAlles(ctx);
        } else if (BEWAAR.equals(a)) {
            Opslag.wisselBewaard(ctx, Woorden.alle(ctx).get(Opslag.huidig(ctx)));
            vernieuwAlles(ctx);
        } else {
            super.onReceive(ctx, intent);
        }
    }

    /** Teken alle geplaatste widgets opnieuw, bijvoorbeeld na een wijziging in de app. */
    static void vernieuwAlles(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (int id : mgr.getAppWidgetIds(new ComponentName(ctx, WoordWidget.class))) teken(ctx, mgr, id);
        planMiddernacht(ctx);
    }

    private static void teken(Context ctx, AppWidgetManager mgr, int id) {
        RemoteViews views;
        if (Build.VERSION.SDK_INT >= 31) {
            Map<SizeF, RemoteViews> maten = new HashMap<>();
            maten.put(new SizeF(100f, 100f), bouw(ctx, KLEIN));
            maten.put(new SizeF(220f, 100f), bouw(ctx, MIDDEL));
            maten.put(new SizeF(220f, 230f), bouw(ctx, GROOT));
            views = new RemoteViews(maten);
        } else {
            Bundle o = mgr.getAppWidgetOptions(id);
            int b = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 180);
            views = bouw(ctx, b < 220 ? KLEIN : h < 230 ? MIDDEL : GROOT);
        }
        mgr.updateAppWidget(id, views);
    }

    private static RemoteViews bouw(Context ctx, int maat) {
        Woorden.Woord w = Woorden.alle(ctx).get(Opslag.huidig(ctx));
        boolean bewaard = Opslag.isBewaard(ctx, w.woord);
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget);

        v.setTextViewText(R.id.label, Opslag.isExtra(ctx) ? "Extra woord" : "Woord van vandaag");
        v.setTextViewText(R.id.woord, w.woord);
        v.setTextViewText(R.id.meta, maat == KLEIN ? w.afbreking : w.afbreking + " · " + w.soort);
        v.setTextViewText(R.id.betekenis, w.betekenis);
        v.setTextViewText(R.id.voorbeeld, w.voorbeeld);
        v.setTextViewText(R.id.herkomst, "Herkomst: " + w.herkomst);
        v.setImageViewResource(R.id.lint, bewaard ? R.drawable.lint_vol : R.drawable.lint_open);
        v.setContentDescription(R.id.lint, bewaard ? "Bewaard, tik om te verwijderen" : "Bewaar dit woord");
        v.setTextViewText(R.id.knopBewaar, bewaard ? "Bewaard" : "Bewaar");

        v.setViewVisibility(R.id.betekenis, maat == KLEIN ? View.GONE : View.VISIBLE);
        v.setInt(R.id.betekenis, "setMaxLines", maat == MIDDEL ? 3 : 5);
        v.setViewVisibility(R.id.voorbeeld, maat == GROOT ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.herkomst, maat == GROOT ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.knopBewaar, maat == KLEIN ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.knopAnder, maat == KLEIN ? "Ander" : "Ander woord");

        v.setOnClickPendingIntent(R.id.knopAnder, uitzending(ctx, ANDER, 1));
        v.setOnClickPendingIntent(R.id.knopBewaar, uitzending(ctx, BEWAAR, 2));
        v.setOnClickPendingIntent(R.id.lint, uitzending(ctx, BEWAAR, 2));
        PendingIntent open = PendingIntent.getActivity(ctx, 3, new Intent(ctx, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.tekst, open);
        return v;
    }

    private static PendingIntent uitzending(Context ctx, String actie, int code) {
        Intent i = new Intent(ctx, WoordWidget.class).setAction(actie);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Om middernacht het nieuwe woord van de dag tonen. */
    private static void planMiddernacht(Context ctx) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        int[] ids = AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, WoordWidget.class));
        Intent i = new Intent(ctx, WoordWidget.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 4, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long middernacht = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 5000;
        am.set(AlarmManager.RTC, middernacht, pi);
    }
}
