#pragma once

#include <QtCore/QElapsedTimer>
#include <QtCore/QObject>
#include <QtCore/QString>
#include <QtCore/QTimer>

#include <functional>
#include <memory>

class Voice;

class VoiceSide
{
public:
    virtual ~VoiceSide() = default;
    virtual void ask(std::function<void(bool)> then) = 0;
    virtual bool record(const QString& file) = 0;
    virtual void finish(std::function<void(bool)> then) = 0;
    virtual bool play(const QString& file, const QString& type, int from) = 0;
    virtual void pause() = 0;
    virtual int at() = 0;

    static std::unique_ptr<VoiceSide> make(Voice* voice);
};

class Voice : public QObject
{
    Q_OBJECT
    Q_PROPERTY(bool available READ available CONSTANT)
    Q_PROPERTY(QString stage READ stage NOTIFY stageChanged)
    Q_PROPERTY(int taken READ taken NOTIFY takenChanged)
    Q_PROPERTY(QString source READ source NOTIFY sourceChanged)
    Q_PROPERTY(bool sounding READ sounding NOTIFY soundingChanged)
    Q_PROPERTY(qreal at READ at NOTIFY atChanged)

public:
    static constexpr int Most = 300000;
    static constexpr int Bits = 32000;
    static constexpr int Rate = 24000;

    explicit Voice(const QString& cache, QObject* parent = nullptr);
    ~Voice() override;

    bool available() const { return m_side != nullptr; }
    QString stage() const { return m_stage; }
    int taken() const { return m_taken; }
    QString source() const { return m_source; }
    bool sounding() const { return m_sounding; }
    qreal at() const { return m_at; }

    Q_INVOKABLE void record();
    Q_INVOKABLE void finish();
    Q_INVOKABLE void discard();
    Q_INVOKABLE void play(const QString& source, const QString& type, int ms, qreal from);
    Q_INVOKABLE void pause();
    Q_INVOKABLE void remove(const QString& path);

    void over();
    void broken();

signals:
    void stageChanged();
    void takenChanged();
    void sourceChanged();
    void soundingChanged();
    void atChanged();
    void heard(const QString& path, int ms);
    void refused(const QString& why);
    void unplayable(const QString& source);

private:
    void turn(const QString& stage);
    void end(bool keep);
    void count();
    void follow();
    void take(const QString& source, bool sounding, qreal at);

    QString m_dir;
    QString m_file;
    QString m_stage;
    QString m_source;
    int m_taken = 0;
    int m_ms = 0;
    int m_run = 0;
    qreal m_at = 0;
    bool m_sounding = false;
    bool m_keep = false;
    QElapsedTimer m_since;
    QTimer m_count;
    QTimer m_follow;
    std::unique_ptr<VoiceSide> m_side;
};
