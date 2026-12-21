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
    Q_INVOKABLE void badge(const QString& counts);
    Q_INVOKABLE void seen(const QString& space, const QString& key);
#if defined(Q_OS_ANDROID)
    void attach();
#endif

signals:
    void tokenArrived(const QString& token, const QString& environment, const QString& name);
    void opened(const QString& link);
};
