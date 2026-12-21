#pragma once

#include <QtCore/QObject>
#include <QtCore/QString>

class Push : public QObject
{
    Q_OBJECT

public:
    explicit Push(QObject* parent = nullptr);
    ~Push() override;

    Q_INVOKABLE void ask();

signals:
    void tokenArrived(const QString& token, const QString& environment, const QString& name);
    void opened(const QString& link);
};
