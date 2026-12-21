#include "files.h"

#include <QtCore/QDateTime>
#include <QtCore/QDir>
#include <QtCore/QFile>
#include <QtCore/QFileInfo>
#include <QtCore/QUrl>

namespace {

QString safeName(QString name)
{
    static const QString bad = QStringLiteral("/\\:*?\"<>|");
    for (QChar& c : name)
        if (bad.contains(c) || c.unicode() < 32)
            c = QLatin1Char('_');
    name = name.trimmed();
    return name.isEmpty() || name == QStringLiteral(".") || name == QStringLiteral("..") ? QStringLiteral("file") : name;
}

}

Files::Files(const QString& cache, QObject* parent)
    : QObject(parent)
    , m_cache(cache)
{
}

QStringList Files::localCopies(const QStringList& urls)
{
    QStringList out;
    const QString dir = m_cache + QStringLiteral("/attach/") + QString::number(QDateTime::currentMSecsSinceEpoch());
    for (const QString& url : urls) {
        if (!url.startsWith(QStringLiteral("content:"))) {
            out << url;
            continue;
        }
        QFile in(url);
        if (!in.open(QIODevice::ReadOnly))
            continue;
        QString name = QFileInfo(url).fileName();
        if (name.isEmpty() || name.contains(QStringLiteral("%")))
            name = QUrl::fromPercentEncoding(name.toUtf8()).section(QLatin1Char('/'), -1);
        const QString slot = dir + QLatin1Char('/') + QString::number(++m_seq);
        if (!QDir().mkpath(slot))
            continue;
        const QString path = slot + QLatin1Char('/') + safeName(name);
        QFile copy(path);
        if (!copy.open(QIODevice::WriteOnly))
            continue;
        while (!in.atEnd()) {
            const QByteArray chunk = in.read(1 << 20);
            if (chunk.isEmpty() || copy.write(chunk) != chunk.size())
                break;
        }
        copy.close();
        out << path;
    }
    return out;
}
