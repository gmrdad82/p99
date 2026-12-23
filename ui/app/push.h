#pragma once

#include <QtCore/QObject>
#include <QtCore/QRegularExpression>
#include <QtCore/QString>
#include <QtCore/QUrl>
#include <QtGui/QDesktopServices>

class Push : public QObject
{
    Q_OBJECT

public:
    explicit Push(QObject* parent = nullptr);
    ~Push() override;

    Q_INVOKABLE void ask();
    Q_INVOKABLE void badge(const QString& counts);
    Q_INVOKABLE void seen(const QString& space, const QString& key);
    Q_INVOKABLE void link(const QUrl& url)
    {
        static const QRegularExpression ours(QStringLiteral("^/[a-z0-9][a-z0-9-]{0,62}(/[A-Za-z]{1,10}-[0-9]{1,15})?/?$"));
        if (url.scheme() == QLatin1String("p99")) {
            emit opened(url.toString());
            return;
        }
        if (url.host() == QLatin1String("p99.pitomd.com")) {
            emit opened(ours.match(url.path()).hasMatch() ? url.toString() : QStringLiteral("p99://board"));
            return;
        }
        QDesktopServices::unsetUrlHandler(url.scheme());
        QDesktopServices::openUrl(url);
        QDesktopServices::setUrlHandler(url.scheme(), this, "link");
    }
#if defined(Q_OS_ANDROID)
    void attach();
#endif

signals:
    void tokenArrived(const QString& token, const QString& environment, const QString& name);
    void challengeArrived(const QString& challenge);
    void opened(const QString& link);
};
