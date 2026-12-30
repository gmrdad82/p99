#pragma once

#include <QtCore/QObject>
#include <QtCore/QString>
#include <QtCore/QUrl>

class Video : public QObject
{
    Q_OBJECT

public:
    using QObject::QObject;

    Q_INVOKABLE void play(const QUrl& file, const QString& type);

signals:
    void refused(const QUrl& file);
};
