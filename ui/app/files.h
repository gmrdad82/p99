#pragma once

#include <QtCore/QObject>
#include <QtCore/QString>
#include <QtCore/QStringList>

class Files : public QObject
{
    Q_OBJECT

public:
    explicit Files(const QString& cache, QObject* parent = nullptr);

    Q_INVOKABLE QStringList localCopies(const QStringList& urls);

private:
    QString m_cache;
    int m_seq = 0;
};
